# Vevin Code

A lightweight, responsive AI coding assistant for explaining code, debugging, reviewing snippets, and drafting small web apps.

## Run locally

Serve this folder with any static web server, then open the address it prints. For example:

```sh
python3 -m http.server 8000
```

The app uses the existing Vevin AI service for account sign-in and AI responses. Sign in with a Vevin account to send prompts. Conversations are saved in the current browser's local storage.

## Features

- Code-focused assistant prompts for explanations, debugging, reviews, and app ideas
- Agent, Review, and Ask coding modes
- Multiple text/code file attachments (up to 200 KB per file; at most 12,000 characters per file are sent)
- Workspace context panel for attached files and session settings
- Streaming responses, conversation history, and copy actions
- Sandboxed preview for HTML code blocks
- Responsive desktop and mobile layouts

Review generated code before using it. Prompts and attached code are sent to the Vevin AI service when submitted.
