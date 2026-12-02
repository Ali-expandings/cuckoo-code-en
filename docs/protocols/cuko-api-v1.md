# Cuko API v1 — Stateful Provider Protocol

> Status: Draft (frozen pending development)
> Version: 1.0-draft
> Date: 2026-11-09

This document defines the unified business protocol between Cuckoo and Stateful Provider. The protocol is not bound to any specific transport method (both local relay and remote servers can connect).

## 1. Protocol Positioning and Design Philosophy

Cuko API is a business protocol designed specifically for **Stateful Provider**, distinguishing it from traditional stateless LLM APIs (such as OpenAI Chat Completions).

**Core Features:**
1. **Incremental Input**: Ordinary round clients (Cuckoo) **only send the current user prompt**, without historical context or tools;
   System Prompt is optionally carried only in the first round (without `providerSessionId`), and compact history is sent once according to 3.3 when switching models.
2. **State Black Box**: The provider is responsible for maintaining the context state of external services.
3. **Universal Abstraction**: The provider can be any form of implementation (local service, remote server, etc.).

## 2. Authentication

All HTTP requests can carry standard authentication headers:

```http
Authorization: Bearer <token>
```

(This header is optional)

## 3. API Description

### 3.1 Get Model List

`GET /v1/models`

**Response Format:**
```json
{
  "data": [
    { "id": "deepseek", "name": "DeepSeek" },
    { "id": "kimi", "name": "Kimi", "supported_inputs": ["text", "file"] }
  ]
}
```

**Description:**
- `id` (required): Unique identifier of the model, used when sending messages.
- `name` (required): User-visible name, used for display in the UI dropdown.
- Providers are allowed to attach any optional fields to the object (such as `supported_inputs`, `context_window`, etc.), and the first version of Cuckoo will ignore unknown optional fields.

### 3.2 Send Message (Streaming)

`POST /v1/responses`

Request Body:
```json
{
  "cuckSessionId": "cuck_uuid_123",
  "providerSessionId": "prov_uuid_abc", 
  "model": "deepseek",
  "requestId": "req_uuid_456",
  "type": "user",
  "input": [
    { "type": "text", "text": "Help me take a look at this document" },
    { "type": "file", "filename": "a.pdf", "mimeType": "application/pdf", "data": "base64..." }
  ]
}
```

**Parameter Description:**
- `cuckSessionId` (required): Unique session identifier generated on the Cuckoo side.
- `providerSessionId` (optional): Session identifier on the provider side. **Not included in the first request (indicates a new conversation); included in subsequent requests with the ID returned last time (indicates conversation continuation).**
- `model` (required): Specified model ID.
- `requestId` (required): Unique request identifier generated on the Cuckoo side, used for idempotency control.
- `input` (required): Array of input content.
  - Text object: `{ "type": "text", "text": "..." }` (user input, tool results, and system prompt segments are all `text`)
  - File object: `{ "type": "file", "filename": "...", "mimeType": "...", "data": "base64..." }`
  - In the first request round (without `providerSessionId`), Cuckoo will append system prompts segmented by `# ` before the user input,
    one `text` element per segment.
- `type` (optional): **Request source/type** (independent of the `type` of `input` elements):
  - `"user"`: User input (default)
  - `"tool"`: Tool execution result (responses and individual script results sent back by the tool loop)
  - `"compress"`: History compact request, see [3.3](#33-history-compact-type-compress) for details.

### 3.3 History Compact (`type: "compress"`)

When a user switches models in a conversation, the new model does not have the old provider session status. Cuckoo will first compact the historical conversation into a
`type: "compress"` request and send it to the new model to let it rebuild the context. Only after it succeeds will the model binding be switched to the new model.

The request body is the same as 3.2, except that the top-level `type` is set to `"compress"`:

```json
{
  "cuckSessionId": "cuck_uuid_123",
  "model": "kimi",
  "requestId": "req_uuid_789",
  "type": "compress",
  "input": [
    { "type": "text", "text": "# Role\nYou are..." },
    { "type": "text", "text": "User:\nHelp me take a look at this document" },
    { "type": "text", "text": "Assistant:\nOkay, let me read it first." },
    { "type": "text", "text": "Tool:\n[Tool Call] read\n..." }
  ]
}
```

**Fields and Semantics:**

- `type`: Fixed to `"compress"`, indicating that this is a historical compact request.
- Compact requests **do not carry `providerSessionId`** (the new model has no state yet, sending it is meaningless).
- `input` is an array, **one `text` element per historical message**, with roles distinguished by prefixes "User:", "Assistant:", "Tool:".
- System prompts (if Cuckoo has records) are sent together as preceding elements.
- **AI thinking content (`think`) is not sent.**
- **Tool calls:** Tool calls not involving `edit` / `deleteFile` do not send real execution results,
  and are uniformly replaced with a fixed text:
  `(This tool call does not involve edit or delete, please recall if you need the call result)`;
  Tool results involving write operations (`edit` / `deleteFile`) must be retained, otherwise the new model will not know the file has been modified.
- Response format is completely consistent with 3.2 (SSE). **Must return the new
  `providerSessionId` in `event: message` or `event: done`**, and Cuckoo saves it for subsequent continuation.
- Body / think / usage in the response will be displayed as an assistant message and saved to the database; ignored if empty.
- If `event: error` is returned, Cuckoo **keeps the original model binding unchanged**, and the user can retry.

> This is the only scenario in the protocol where historical context is sent; regular incremental conversations still only send the current input.

## 4. Streaming Response (SSE)

Responses must use `Content-Type: text/event-stream`.

### 4.1 Event Types

**1. Incremental Message (`event: message`)**
```text
event: message
data: {"cuckSessionId": "cuck_uuid_123", "providerSessionId": "prov_uuid_abc", "output": ["You"]}
```
- **Important**: If this request is a new conversation (the request does not carry `providerSessionId`), it **must** include `providerSessionId` in the first pushed frame so that Cuckoo can save it for the next continuation.
- Subsequent frames can only contain incremental `output`.

**2. End Event (`event: done`)**
```text
event: done
data: {
  "finishReason": "stop",
  "usage": {
    "input_tokens": 10,
    "output_tokens": 5,
    "total_tokens": 15
  }
}
```
- Indicates that this generation has ended normally.
- Must include `usage` statistics (if the Provider cannot get the real token count, please provide an estimated value).

**3. Error Event (`event: error`)**
```text
event: error
data: {"code": "provider_unavailable", "message": "Connection disconnected"}
```
- Pushed when an error occurs midway through streaming.
- Should actively disconnect after pushing.

## 5. Error Handling

HTTP request level and error object structure in `event: error`:

```json
{
  "code": "invalid_request",
  "message": "Human-readable error description"
}
```

**Standard Error Code Dictionary:**
- `authentication_required`: Authentication required.
- `provider_unavailable`: Provider currently unavailable.
- `rate_limit_exceeded`: Rate limit triggered.
- `invalid_request`: Request parameters are invalid.
- `request_timeout`: Request timeout.
- `idempotency_conflict`: Duplicate requestId.
- `internal_error`: Provider internal fallback error.

*Note: Cuckoo will prioritize mapping UI prompts based on `code`. If no match is found, `message` will be displayed directly.*

## 6. Idempotency and Connection Management

1. **Idempotency**: Providers need to record processed `requestId`s. If a duplicate `requestId` is received, it must be directly rejected, returning `idempotency_conflict` (HTTP 409 or pushing `event: error` in SSE).
2. **Connection Disconnection**: If Cuckoo actively disconnects during the streaming generation process (e.g., the user clicks "Stop Generation"), the Provider needs to detect the disconnection and stop the underlying generation as much as possible.

## 7. Cuckoo UI Interaction Mapping (Reference)

- **First conversation**: User sends prompt -> Cuckoo generates `requestId`, `cuckSessionId` -> Requests `POST /v1/responses` with `input`.
- **Streaming display**: Parses `event: message` -> Extracts `output[0]` -> Renders in `assistant-ui` bubble.
- **Continuing conversation**: User sends again -> Cuckoo retrieves the previously saved `providerSessionId` -> Initiates request.
- **Switching model**: After confirmation, sends compressed history with `type: "compress"` -> Successfully saves new `providerSessionId`
  and switches model; on failure, keeps original binding.
- **Exception handling**: Parses `event: error` -> Checks `code` -> UI pops up prompt.
