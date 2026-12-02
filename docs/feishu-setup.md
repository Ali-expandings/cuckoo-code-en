# Feishu Sync Configuration Guide (with Screenshots)

> This document walks you through configuring the Feishu bot so that **Feishu mobile app** can also send and receive Cuckoo Code conversations.
> The whole process takes about **10 minutes** and requires only a Feishu account (free).

---

## Table of Contents

1. [Register a Feishu account](#1-register-a-feishu-account)
2. [Create a "Custom App"](#2-create-a-custom-app)
3. [Get App ID / App Secret](#3-get-app-id--app-secret)
4. [Add "Bot" capability](#4-add-bot-capability)
5. [Enable permissions](#5-enable-permissions)
6. [Configure event subscriptions (Important!)](#6-configure-event-subscriptions-important)
7. [Publish the app](#7-publish-the-app)
8. [Enter credentials in Cuckoo](#8-enter-cuckoo-credentials)
9. [Send a message to the bot in Feishu](#9-send-a-message-to-the-bot-in-feishu)
10. [Done!](#10-done)

---

## 1. Register Feishu Account

1. Open **https://www.feishu.cn/** → Register (phone number is enough, free)
2. During registration, you will be asked to **create an organization/team** (name it anything, personal use is fine, no enterprise verification required)

---

## 2. Create "Custom Enterprise App"

1. Open **https://open.feishu.cn/app** → Log in with the account you just registered
2. Click "**Create Custom Enterprise App**"
3. Fill in **App Name** (e.g., `Cuckoo`), icon is optional → **Create**

![App List](images/feishu/01-app-list.png)

---

## 3. Get App ID / App Secret

1. After entering the app, click "**Credentials & Basic Information**" on the left
2. Copy these two values (to be filled into Cuckoo later):
   - **App ID** (e.g., `cli_xxxxxx`)
   - **App Secret** (Click "View")

![Credentials & Basic Information](images/feishu/02-credentials.png)

---

## 4. Add "Bot" Capability

1. Click "**Add App Capability**" on the left
2. Find "**Bot**" → Click "**Add**"

![Add App Capability](images/feishu/03-capability.png)

---

## 5. Enable Permissions

1. Click "**Permission Management**" on the left
2. Search and enable the following permissions:
   - **`im:message`** (Get and send single and group chat messages)
   - **`im:message:send_as_bot`** (Send messages as an app)
   - **`im:message.p2p_msg:readonly`** (Read single chat messages sent by users to the bot)

![Permission Management](images/feishu/05-auth.png)

---

## 6. Configure Event Subscription (Crucial!)

> ⚠️ **This is the easiest step to miss**. Misconfiguration will cause "can send but cannot receive".

1. Left side "**Events & Callbacks**" → Select "**Event Configuration**"
2. **Subscription Type** → Select "**Use long connection to receive events**" (⚠️ **Not** "Send to developer server") → Click "**Save**"
3. "**Added Events**" → Click "**Add Event**" → Search "**Receive Message**" → Add **`im.message.receive_v1`**

![Events & Callbacks](images/feishu/06-event.png)

> 💡 Benefits of long connection: **No public IP required, no server required**, ordinary computers can use it directly.

---

## 7. Publish App

1. Left side "**Version Management & Release**"
2. Click "**Create Version**" → Enter version number (e.g., `1.0.0`) → "**Request Publishing**"
3. You are the administrator → **Approved** (instant approval)

![Version Management and Publishing](images/feishu/07-version.png)

> ⚠️ **If you change any of the configurations above, you must recreate the version + publish**, otherwise it will not take effect!

---

## 8. Fill in Credentials in Cuckoo

1. Open Cuckoo Code, click the **Feishu** icon (bubble) in the left activity bar
2. Enter **App ID** and **App Secret**
3. Turn on the **Enable Feishu Sync** switch
4. Click **Save and Connect**
5. The status should change to **Connected** (green dot)

---

## 9. Send a Message to the Bot in Feishu

> ⚠️ **You must do this step**, otherwise Cuckoo will not know who to send the message to.

1. Open the **Feishu App** (mobile/desktop)
2. Search for your application name (such as `Cuckoo`) -> Enter conversation
3. **Send a message** (such as "Hello")
4. Return to the Cuckoo Feishu page -> **Push Target** should change to **Recorded**

> If there is **no input box**: Confirm that step 6 "Event Subscription" is configured, step 7 is published, and the application "Availability Scope" includes yourself.

---

## 10. Done!

Now:

| Operation | Result |
|---|---|
| Send message in Cuckoo | Feishu receives "👤 Me: xxx" |
| AI reply | Feishu receives "🤖 AI: xxx" (pure conversation) |
| AI calls tool | Feishu receives "🔧 Calling / ✅ Done" |
| **Send message in Feishu** | **Sent to AI in Cuckoo current window** |

---

## FAQ

### Q: Status is always "Connecting"?
- Check if App ID / App Secret are correct
- Check if "Subscription Mode" in step 6 is set to "Use Long Connection"

### Q: Feishu cannot receive messages?
- Check if you **sent a message to the bot in Feishu** in step 9 (record push target)
- Check if "Push Target" shows "Recorded"

### Q: Cannot find bot / No input box?
- Check if `im.message.receive_v1` is configured in step 6 "Event Subscription"
- Check if step 7 is **published**
- Check if application "Availability Scope" includes yourself

### Q: Configuration changes do not take effect?
- **You must recreate the version + publish** (Step 7)

---

*This document was generated by Cuckoo Code.*
