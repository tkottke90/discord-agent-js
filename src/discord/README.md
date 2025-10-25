# Discord Module

This module handles all Discord bot functionality, including message handling, permissions management, and communication with the Discord API.

## Overview

The Discord module provides:
- Discord bot initialization and event handling
- Message processing with AI integration
- Redis-based internal event system for cross-service communication
- Permission validation and invite URL generation
- Utility functions for message handling (chunking, sending, replying)

## Architecture

```
src/discord/
├── index.ts              # Main bot initialization and event registration
├── message.events.ts     # Message event handlers (MessageCreate, MessageUpdate)
├── helpers.ts            # Utility functions for message handling
├── helpers.spec.ts       # Unit tests for helper functions
├── interfaces.ts         # TypeScript interfaces and types
└── permissions.ts        # Permission checking and invite URL generation
```

## Files

### `index.ts`

Main entry point for the Discord bot. Handles:
- Bot client initialization with required intents
- Event registration (ClientReady, MessageCreate, MessageUpdate)
- Redis subscription for internal events
- Configuration validation

**Key Functions:**
- `initialize()` - Initializes and logs in the Discord bot
- `registerEvents()` - Registers Discord event handlers
- `setupInternalListener()` - Sets up Redis pub/sub for internal communication

**Required Intents:**
- DirectMessages
- DirectMessageTyping
- Guilds
- GuildMessages
- GuildMessageTyping
- GuildMembers
- MessageContent

**Internal Events (via Redis):**
The bot listens to the `discord` Redis channel for these event types:
- `send:channel` - Send a message to a specific channel
- `send:user` - Send a DM to a specific user
- `send:typing` - Show typing indicator in a channel
- `reply:message` - Reply to a specific message

### `message.events.ts`

Handles Discord message events and integrates with the LLM worker pool.

**Event Handlers:**
- `MessageCreate(message)` - Processes new messages
  - Ignores bot messages
  - Checks for required permissions
  - Detects bot mentions
  - Queues LLM processing jobs via worker pool
  - Handles errors gracefully

- `MessageUpdate(message)` - Handles message edits (currently logs only)

**LLM Integration:**
- `getLlmClient()` - Factory function that creates the appropriate LLM client based on configuration
- Supports multiple LLM engines: Ollama, DigitalOcean AI
- Includes a system prompt with persona parameters (humor, sarcasm, creativity, etc.)

### `helpers.ts`

Utility functions for handling Discord messages with automatic chunking and error handling.

**Core Functions:**

#### `chunkMessage(text, maxLength)`
Splits long messages into chunks that fit within Discord's character limit.
- Default max length: 2000 characters
- Respects line breaks to avoid breaking sentences
- Handles edge cases (single long words, empty strings)

#### `sendMessage(sender, text, maxLength)`
Sends a message to any Discord entity with a `.send()` method (channels, users, etc.).
- Automatically chunks long messages
- Returns array of sent Message objects
- Default max length: 1800 characters (buffer for safety)

#### `sendMessages(sender, messages, delayMs)`
Sends multiple messages in sequence with optional delay between them.
- Skips empty messages
- Optional delay parameter for rate limiting

#### `replyMessage(replier, text, maxLength)`
Replies to a message with automatic chunking.
- Works with any entity that has a `.reply()` method
- Default max length: 1800 characters

#### `replyMessages(replier, messages, delayMs)`
Replies with multiple messages in sequence.

#### `responseHandler(type, target, message)`
Overloaded function that handles different response types:
- `'reply'` - Calls `replyMessage()`
- `'send'` - Calls `sendMessage()`
- `'dm'` - Calls `sendMessage()` for direct messages

### `interfaces.ts`

TypeScript type definitions for the Discord module.

**Types:**

#### `MessageSender`
Interface for any Discord entity that can send messages (channels, users, etc.).
```typescript
interface MessageSender {
  send(options: string | MessagePayload | MessageCreateOptions): Promise<Message>;
}
```

#### `MessageReplier`
Interface for any Discord entity that can reply to messages.
```typescript
interface MessageReplier {
  reply(options: string | MessagePayload | MessageCreateOptions): Promise<Message>;
}
```

#### `DiscordEvents`
Union type for internal Redis events:
- `send:channel` - Send to channel
- `send:typing` - Show typing indicator
- `send:user` - Send DM to user
- `reply:message` - Reply to specific message

### `permissions.ts`

Manages Discord bot permissions and generates invite URLs.

**Constants:**

#### `REQUIRED_PERMISSIONS`
Array of required permission flags:
- AddReactions
- AttachFiles
- CreatePublicThreads
- EmbedLinks
- ManageMessages
- ManageThreads
- MentionEveryone
- ReadMessageHistory
- SendMessages
- SendMessagesInThreads
- UseExternalEmojis
- ViewChannel

**Functions:**

#### `checkBotPermissions(client)`
Validates that the bot has all required permissions in each guild.
- Logs warnings for missing permissions
- Runs automatically on bot ready event

#### `generateInviteUrl(clientId)`
Generates an OAuth2 invite URL with all required permissions.
- Combines all required permissions into a single permission integer
- Returns a ready-to-use invite URL

## Configuration

The Discord module requires configuration in your `config/` files:

```json
{
  "discord": {
    "token": "YOUR_BOT_TOKEN",
    "inviteUrl": "OPTIONAL_CUSTOM_INVITE_URL",
    "llmClient": "ollama"
  },
  "llmClients": {
    "ollama": {
      "engine": "ollama",
      "baseUrl": "http://localhost:11434"
    },
    "digitalocean": {
      "engine": "digitalocean",
      "baseUrl": "https://api.digitalocean.com/v2/ai",
      "apiKey": "YOUR_API_KEY"
    }
  }
}
```

## Usage

### Initializing the Bot

```typescript
import createDiscordBot from './discord/index.js';

// Initialize and start the bot
createDiscordBot();
```

### Using Helper Functions

```typescript
import { sendMessage, replyMessage, chunkMessage } from './discord/helpers.js';

// Send a message to a channel
await sendMessage(channel, 'Hello, world!');

// Reply to a message (with automatic chunking)
await replyMessage(message, longText);

// Manually chunk a message
const chunks = chunkMessage(veryLongText, 2000);
```

### Sending Internal Events via Redis

```typescript
import * as redis from '../redis.js';

const client = redis.getClient();

// Send a message to a channel
await client.publish('discord', JSON.stringify({
  type: 'send:channel',
  channelId: '123456789',
  message: 'Hello from another service!'
}));

// Show typing indicator
await client.publish('discord', JSON.stringify({
  type: 'send:typing',
  channelId: '123456789'
}));
```

## Testing

The module includes comprehensive unit tests for helper functions. Run tests with:

```bash
npm test
```

Tests cover:
- Message chunking logic
- Send/reply functionality
- Type compatibility
- Edge cases (empty messages, very long messages, etc.)

## Dependencies

- `discord.js` - Discord API wrapper
- `config` - Configuration management
- `redis` - Redis client for internal events
- LLM clients (Ollama, DigitalOcean AI)

## Error Handling

The module includes robust error handling:
- Validates configuration on startup
- Checks permissions before processing messages
- Gracefully handles message send failures
- Logs errors with context for debugging
- Attempts to notify users when errors occur

## Future Enhancements

Potential improvements:
- Slash command support
- Message context/history for better AI responses
- Rate limiting and cooldowns
- User preference storage
- Multi-guild configuration support

