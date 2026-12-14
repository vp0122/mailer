# AutoMailer

A simple mail client for a Resend inbox: compose (plain text, rich text or pasted HTML), Inbox/Sent/Drafts/Archive/Spam/Trash, and delivery tracking (delivered, opened, clicked, bounced) on sent emails.

## Setup

`.env` in the project folder:

```
RESEND_API_KEY=re_...
# optional
INBOX_ADDRESS=hr@example.com
PORT=3001
```

```
npm install
npm run build
npm start          # http://localhost:3001
```

For development with hot reload: `npm run dev` (UI on http://localhost:5173).

## How it uses Resend

- All emails are sent through the Inbox API (new emails as draft + send, replies with the reply endpoint), so they appear in Sent and in their thread.
- Status comes from the Emails API, matched by email id.
- Every email is sent with an HTML part, because plain-text emails can't record opens.
- Free plan: 100 emails/day, 3,000/month, 3 inboxes.
