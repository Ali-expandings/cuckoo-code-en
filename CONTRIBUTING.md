# Contributing to Cuckoo Code

Thank you for considering contributing to Cuckoo AI Pro! We welcome any form of contribution, including but not limited to:

- Reporting bugs
- Submitting feature suggestions
- Improving documentation
- Submitting code fixes or new features

## Development Environment Setup

1. Fork this repository and clone it locally
2. Install dependencies: `npm install`
   - If npm prompts that electron postinstall script is blocked (allowScripts), run:
     - `npm install-scripts approve electron`
     - Then `npm install`
   - Otherwise, the electron binary will not be downloaded and startup will fail
3. Start the application: `npm start`

## Code Style

- Use 2 spaces for indentation
- Use `const` and `let`, avoid `var`
- Use clear, descriptive variable and function naming
- Add necessary comments, especially for complex logic parts
- Keep code clean and follow the "Principle of Least Surprise"

## Submitting a Pull Request

1. Ensure your branch is based on the latest `main` branch
2. Test your changes before submitting: `npm start`
3. Use clear and concise descriptions for commit messages, reference formats:
   - `feat: Add new tool support`
   - `fix: Fix command execution timeout issue`
   - `docs: Update README`
   - `refactor: Refactor tool registration logic`
4. Please describe the changes and test conditions when submitting a PR

## Reporting Bugs

Please include in the Issue:
- Operating system version
- Node.js version
- Steps to reproduce
- Expected vs actual behavior
- Screenshots or logs (if applicable)

## Adding New Tools

If you want to add new tool support, please refer to the existing implementation under the `tools/` folder:

1. Create `{ToolName}Tool.js` in `tools/`
2. Implement the `execute(params, context)` method
3. Export in `tools/index.js`
4. Register to `ToolRegistry` in `main.js`
5. Update `tools/rules.md` and `README.md`

## Maintainer

For the process of merging external contributions, acknowledgment requirements, and checklists, see [`docs/maintainer.md`](docs/maintainer.md).

## License

This project uses the GPL-3.0 license, and all contributions will follow this license.
