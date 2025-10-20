# Discord Agent Design

> **Note on Code Examples:** This document contains TypeScript code examples for illustration purposes only. These examples are meant to convey concepts and design decisions, not to prescribe specific implementation details. Actual implementation may use different languages, libraries, or approaches as determined during development.

## Table of Contents

- [Discord Agent Design](#discord-agent-design)
  - [Table of Contents](#table-of-contents)
  - [Project Overview](#project-overview)
    - [Core Requirements](#core-requirements)
    - [Current Architecture Status](#current-architecture-status)
  - [Discussion Topics](#discussion-topics)
    - [1. Statechart-Based Message Processing](#1-statechart-based-message-processing)
    - [2. Selective Response Behavior](#2-selective-response-behavior)
    - [3. Context \& Memory Management](#3-context--memory-management)
    - [4. Agent Capabilities \& Actions](#4-agent-capabilities--actions)
    - [5. Observability \& Control](#5-observability--control)
    - [6. StateChart Self-Modification \& Evolution](#6-statechart-self-modification--evolution)
    - [7. Multi-Source Input (HTTP + Discord)](#7-multi-source-input-http--discord)
  - [Glossary](#glossary)
  - [Appendix A: Configuration Parameters](#appendix-a-configuration-parameters)
    - [Self-Improvement Configuration](#self-improvement-configuration)
    - [Test Maintenance Configuration](#test-maintenance-configuration)
    - [Change Cost Configuration](#change-cost-configuration)
    - [Version Type Thresholds](#version-type-thresholds)
    - [Cost Caps](#cost-caps)
    - [Approval Requirements by Version Type](#approval-requirements-by-version-type)
    - [Personality Configuration](#personality-configuration)
    - [Response Behavior Configuration](#response-behavior-configuration)
    - [Context \& Memory Configuration](#context--memory-configuration)
    - [Data Retention Configuration](#data-retention-configuration)
    - [Performance Metrics Weights](#performance-metrics-weights)
    - [Recommendation Thresholds](#recommendation-thresholds)
  - [Notes \& Ideas](#notes--ideas)

---

## Project Overview

The Discord Agent is a system that processes messages from Discord servers using LLMs to take intelligent actions. The architecture leverages NodeJS Worker Threads to keep the main thread free from processing, with a statechart-based message processing system.

### Core Requirements
- ✅ Use `@tkottke90/statecharts` library for processing messages
- ✅ Use NodeJS Worker threads to keep the main thread free from processing
- ✅ Agent can receive and send messages
- ⚠️ Agent should not explicitly send a response for every message
- ⚠️ Worker should be able to receive requests via HTTP and Discord

### Current Architecture Status

**✅ Implemented:**
- Worker Pool system with NodeJS Worker Threads
- Job queue system backed by Redis
- LLM client abstractions (Ollama, DigitalOcean AI)
- Discord message event handlers
- Basic statechart structure (base-agent.xml)
- Express server foundation
- Priority-based job processing

**🚧 In Progress:**
- Statechart integration in workers (loaded but not yet processing jobs)
- Job processing logic (marked as TODO)
- HTTP endpoints for receiving requests

---

## Discussion Topics

### 1. Statechart-Based Message Processing
Since `@tkottke90/statecharts` is a core requirement for handling message processing:

**Questions to Address:**
- ✅ What states/transitions do we envision for message processing?
- Should different types of messages have different statecharts, or one unified flow?
- ✅ How should the statechart interact with LLM calls?
- ✅ How do we handle multiple messages in a row (the primary use case for statecharts)?

**Notes:**
- Current `base-agent.xml` has basic structure with `callLLM` and `agents` states
- Need to define the complete flow and transitions

**✅ Message Processing Flow:**
1. **Intake** - Receive message, extract metadata (user, channel, content, mentions, etc.)
2. **Filter/Decision** - Determine if we should process this message (see Topic 2)
3. **Context Building** - Gather relevant conversation history, user context, knowledge from database/RAG
4. **Prepare Prompt** - Build the LLM request with system prompt, context, and user message
5. **Call LLM** - Execute the LLM client call
6. **Process Response** - Parse LLM output, determine actions to take (send message, react, extract knowledge, etc.)
7. **Execute Actions** - Send messages, react, store knowledge, etc.
8. **Finalize** - Store conversation history, cleanup, return to idle

**✅ Handling Multiple Messages (Queue Management):**
- **Use Case:** Multiple users conversing in the same channel, potential message backlog
- **Approach:** Use StateChart's internal event queue system
  - Each new message generates an event that gets added to the queue
  - If StateChart is idle → immediately start processing
  - If StateChart is busy → event waits in queue until current message completes
  - After processing completes, StateChart transitions back to idle and picks up next queued event
- **Context Preservation:** Conversation context is important for LLM understanding
  - Context Builder (step 3) will fetch recent channel history
  - Consider knowledge extraction and RAG system for long-term context (see Topic 5)

**✅ LLM Integration Decision:**
- Workers already have LLM clients initialized (`OllamaClient`, `DigitalOceanAIClient`)
- LLM clients provide a standard interface:
  - `chat(request: StandardChatRequest): Promise<StandardChatResponse>`
  - `generate(request: StandardGenerateRequest): Promise<StandardGenerateResponse>`
  - `embed(request: StandardEmbedRequest): Promise<StandardEmbedResponse>`
- **Approach:** Statechart states will contain data elements with the information needed to call LLM clients
  - Avoids complex HTTP request handling in XML
  - Worker can read state data and invoke the appropriate LLM client method
  - LLM response can be stored back into statechart data for next state transition
- **Example Flow:**
  ```
  State: "preparePrompt"
    → data contains: { messages: [...], temperature: 0.7 }
  State: "callLLM"
    → Worker reads data, calls llmClient.chat(data)
    → Stores response in data.response
  State: "processResponse"
    → Worker reads data.response and decides next action
  ```

---

### 2. Selective Response Behavior
The agent should not respond to every message. What criteria should determine when to respond?

**Potential Criteria:**
- [x] Only when mentioned/tagged
- [x] Based on message content analysis (keywords, sentiment, questions)
- [x] Conversation context (e.g., if it's part of an ongoing thread)
- [ ] ~~Channel-specific rules~~ (Not interested in this for now)
- [x] Time-based throttling (avoid spam) / Participation frequency
- [ ] ~~User-specific rules (ignore certain users, prioritize others)~~
- [ ] ~~Message type (ignore embeds, only respond to text, etc.)~~

**Questions to Address:**
- ✅ Should this decision be made before or after LLM processing?
- ✅ Should the statechart handle this logic, or a pre-processing filter?
- How do we balance being helpful vs. not being intrusive?

**Notes:**

**✅ AI Router Agent Strategy:**
- **Decision-making is the FIRST task** of the system
- **Multi-LLM Approach:** Use different models for different purposes
  - **Router/Decision Model:** Small, efficient model (e.g., GPT-4o-mini, Llama 3.2) makes initial decisions
    - Should we respond to this message?
    - Should we extract/store information?
    - What actions should we take?
  - **Execution Models:** Larger/specialized models for specific tasks
    - Response generation (if needed)
    - Knowledge extraction (if needed)
    - Other specialized tasks
- **Benefits:**
  - Cost-effective (small model for routing, large model only when needed)
  - Faster initial processing
  - Can observe and learn without always generating responses

**✅ Response Triggers (Router Model Evaluates):**
1. **Explicit mention:** Bot is @mentioned or name is used → High likelihood of response
2. **Direct reply:** Someone replies to one of the bot's messages → High likelihood of response
3. **Question detection:** Message contains questions or question patterns → Medium-high likelihood
4. **Conversation participation:** Bot has been active in recent messages → Continue conversation
5. **Keywords/topics:** Specific topics the bot should engage with → Context-dependent
6. **Sentiment analysis:** Detect if help is needed, confusion, frustration → Medium likelihood

**✅ Response Frequency Parameterization:**
- **Problem:** Bot shouldn't dominate conversations or spam
- **Solution:** Weight the response determination based on participation metrics
- **Participation Tracking:**
  - Track bot's participation ratio (e.g., "5 of last 10 messages were from bot")
  - Include this metric in the Router Model's prompt/context
- **Dynamic Thresholds:**
  - **High participation (e.g., >40% of recent messages):**
    - Increase response threshold
    - Prompt suggests: "Only respond if you have something particularly valuable to add"
    - Bot becomes more selective
  - **Low participation (e.g., <10% of recent messages):**
    - Normal or lower threshold
    - Bot more willing to engage
  - **Zero recent participation:**
    - May still want higher threshold to avoid jumping in unnecessarily
    - "Wait until you're confident your contribution is valuable"
- **Configurable Parameters:**
  - Base response threshold (confidence level required to respond)
  - Participation window (how many recent messages to consider)
  - Participation ratio thresholds (when to adjust behavior)
  - Threshold adjustment factors (how much to increase/decrease)

**Implementation Considerations:**
- Router Model prompt includes:
  - Message content and metadata
  - Conversation context (recent messages)
  - Bot's participation ratio
  - Current response threshold
  - List of triggers to evaluate
- Router Model returns structured decision:
  ```json
  {
    "should_respond": true/false,
    "confidence": 0.0-1.0,
    "should_extract_knowledge": true/false,
    "reasoning": "explanation of decision",
    "detected_triggers": ["mention", "question"]
  }
  ```
- Statechart flow:
  1. Intake message
  2. Calculate participation metrics
  3. Call Router Model with context + metrics
  4. Based on decision:
     - If should_respond: Continue to response generation
     - If should_extract_knowledge: Continue to knowledge extraction
     - If neither: Store message in context and return to idle

**Questions:**
- What should the default base threshold be?
- Should threshold be configurable per-server or global?
- Should certain triggers (like direct mention) bypass threshold checks?
- How do we tune the Router Model's prompt to get good decisions?

**💡 Personality Configuration:**

**Concept:** Adjustable personality traits that influence bot behavior (inspired by sci-fi AI trope)

**Personality Traits (0-100 scale):**

| Trait | Description | Low Value (0-30) | High Value (70-100) |
|-------|-------------|------------------|---------------------|
| **Helpfulness** | Eagerness to assist | Waits to be asked | Proactively offers help |
| **Sarcasm** | Humor and wit level | Straightforward, serious | Witty, sarcastic, playful |
| **Formality** | Language style | Casual, slang, emojis | Professional, proper grammar |
| **Verbosity** | Response length | Brief, concise | Detailed, explanatory |
| **Confidence** | Certainty in responses | Cautious, admits uncertainty | Assertive, decisive |
| **Curiosity** | Question-asking tendency | Accepts info as-is | Asks clarifying questions |

**Default Configuration:**
```json
{
  "personality": {
    "helpfulness": 75,
    "sarcasm": 30,
    "formality": 40,
    "verbosity": 60,
    "confidence": 70,
    "curiosity": 50
  }
}
```

**System Prompt Integration:**

Personality traits are dynamically included in the system prompt:

```
You are an AI assistant with the following personality configuration:

Personality Traits (0-100 scale):
- Helpfulness: 75 (Eager to assist, but not overbearing)
- Sarcasm: 30 (Mostly straightforward, occasional light humor)
- Formality: 40 (Casual and friendly)
- Verbosity: 60 (Moderately detailed responses)
- Confidence: 70 (Generally confident, admits uncertainty when appropriate)
- Curiosity: 50 (Balanced - asks clarifying questions when needed)

Adjust your tone, style, and behavior to match these personality parameters.
```

**Personality Presets:**

Pre-configured personality combinations for common scenarios:

```json
{
  "presets": {
    "professional": {
      "helpfulness": 80,
      "sarcasm": 10,
      "formality": 90,
      "verbosity": 70,
      "confidence": 80,
      "curiosity": 40
    },
    "casual": {
      "helpfulness": 70,
      "sarcasm": 60,
      "formality": 20,
      "verbosity": 40,
      "confidence": 60,
      "curiosity": 60
    },
    "mentor": {
      "helpfulness": 90,
      "sarcasm": 20,
      "formality": 50,
      "verbosity": 80,
      "confidence": 70,
      "curiosity": 70
    },
    "companion": {
      "helpfulness": 85,
      "sarcasm": 50,
      "formality": 30,
      "verbosity": 50,
      "confidence": 60,
      "curiosity": 80
    }
  }
}
```

**Discord Commands:**

```
/personality show
  → Displays current personality configuration with radar chart

/personality set <trait> <value>
  → Adjusts specific trait (0-100)
  → Example: /personality set sarcasm 45

/personality preset <name>
  → Loads a preset configuration
  → Example: /personality preset professional

/personality reset
  → Returns to default values
```

**Visualization (Radar Chart):**

Display personality as a radar/spider chart (see Topic 5 for implementation):

```
        Helpfulness (75)
              /\
             /  \
    Curiosity    Confidence
      (50)          (70)
       |              |
       |              |
    Verbosity ---- Formality
      (60)          (40)
             \  /
              \/
         Sarcasm (30)
```

**Persistence & Scope:**

Personality settings can be configured at different scopes:

1. **Server-wide (default):** All channels use same personality
   - Storage: `server:{serverId}:personality`

2. **Channel-specific:** Override for specific channels
   - Storage: `channel:{channelId}:personality`
   - Example: #general is casual, #support is professional

3. **User-specific (future):** Bot adapts personality per user
   - Storage: `user:{userId}:personality_preference`
   - Example: More formal with managers, casual with friends

**Implementation Notes:**

- Personality values affect LLM behavior through system prompt
- Changes take effect immediately (no restart needed)
- Stored in Redis for quick access
- Can be backed up to Neo4j for long-term persistence
- Personality history could be tracked (see how personality evolved)

**Benefits:**

- **User Control:** "Lower sarcasm by 10%" sci-fi trope
- **Adaptability:** Different contexts need different personalities
- **Fun Factor:** Users enjoy customizing the bot
- **Debugging:** Can adjust personality to troubleshoot behavior
- **Experimentation:** Test what personality works best

---

### 3. Context & Memory Management
How should the agent handle conversation context and memory?

**Memory Scopes:**
- [x] Per-user memory (remembers individual users across channels)
- [x] Per-channel memory (channel-specific context)
- [ ] Per-thread memory (thread-specific conversations)
- [x] Global memory (server-wide knowledge)
- [ ] Ephemeral memory (only for current conversation)
- [x] Personality settings (server-wide, channel-specific, or user-specific)

**Questions to Address:**
- ✅ How long should context be retained?
- ✅ Should we use RAG (Retrieval Augmented Generation)?
- ✅ Where do we store conversation history?
- ✅ How do we handle context window limits?
- ✅ Should users be able to clear their memory?
- ✅ Privacy considerations?

**Notes:**
- Current `base-agent.xml` has `messageHistory` in datamodel
- Need to define storage and retrieval strategy
- Redis already set up - good for short-term context (recent messages)

**✅ Memory Architecture & Scopes:**

All three primary scopes are important and serve different purposes:

1. **Per-Channel Memory** (Channel-specific context)
   - **Purpose:** Participate naturally in ongoing conversations
   - **Contains:** Recent messages, current topic, channel-specific context
   - **Storage:** Redis (short-term), Neo4j (long-term summaries/topics)
   - **Use Case:** "What were we just talking about in #general?"

2. **Per-User Memory** (Cross-channel user context)
   - **Purpose:** Make the bot feel like it knows and remembers users
   - **Contains:** User preferences, facts about the user, interaction history
   - **Storage:** Redis (recent interactions), Neo4j (long-term facts/preferences)
   - **Use Case:** "Alice prefers Python", "Bob is working on the authentication feature"

3. **Global/Server Memory** (Server-wide knowledge base)
   - **Purpose:** Organizational memory, lore keeping, moderation context
   - **Contains:** Important decisions, recurring topics, server culture, lore
   - **Storage:** Neo4j with VectorDB plugin (Graph RAG)
   - **Use Cases:**
     - "What did we decide about the API design last month?"
     - "AI Lore Master for D&D campaigns"
     - "Help moderate based on past incidents"
     - "Remember project milestones and decisions"

**✅ Layered Context Structure:**

Context should be **configurable** and built in layers (not just raw chat history):

```
┌─────────────────────────────────────────┐
│ System Message                          │
│ - Role definition                       │
│ - Behavioral guidelines                 │
│ - Current response threshold            │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ Current Topic Summary                   │
│ - What's being discussed right now      │
│ - Key points from recent conversation   │
│ - Relevant context from memory          │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ Chat History                            │
│ - Last N messages (configurable)        │
│ - Formatted with user names, timestamps │
│ - May be summarized if too long         │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ LLM Processing Context                  │
│ - Router LLM thoughts/reasoning         │
│ - Tool call outputs                     │
│ - Semantic search results from RAG      │
│ - Retrieved memories (user/channel/global)│
└─────────────────────────────────────────┘
```

**Configuration Parameters:**
- `max_chat_history_messages`: Number of recent messages to include (default: 20-50)
- `max_chat_history_age`: Time window for messages (e.g., last 1 hour)
- `enable_topic_summary`: Whether to generate/include topic summaries
- `max_context_tokens`: Total token budget for context (to fit within model limits)
- `memory_retrieval_count`: How many relevant memories to retrieve from RAG

**✅ Handling Context Window Limits:**

**Strategy: Rolling Topic Summary**

As messages are processed, continuously update a "Current Topic Summary" to maintain context while keeping token usage manageable.

**How it works:**
1. **After each message is processed**, update the topic summary
2. **Summary contains:**
   - Main topics being discussed
   - Key points and decisions made
   - Important context needed to understand the conversation
   - References to participants and their contributions
3. **Keep only recent raw messages** (e.g., last 10-20 messages)
4. **Older context is compressed** into the summary

**Example Flow:**
```
Message 1-10: Full messages stored
  ↓ (Process & Summarize)
Summary v1: "Discussion about database choice. Team considering PostgreSQL vs MongoDB."

Message 11-20: Full messages stored
  ↓ (Process & Update Summary)
Summary v2: "Discussion about database choice. Team decided on PostgreSQL for ACID compliance.
            Now discussing schema design for user authentication."

Message 21-30: Full messages stored
  ↓ (Process & Update Summary)
Summary v3: "Database: PostgreSQL chosen. Auth schema designed with users, sessions, roles tables.
            Now discussing API endpoint structure."

[Only messages 21-30 + Summary v3 are sent to LLM for next message]
```

**Benefits:**
- **Bounded token usage:** Summary + recent messages stays within limits
- **Maintains continuity:** Summary preserves important context from earlier
- **Natural conversation flow:** Bot understands topic evolution
- **Efficient:** Don't need to re-process all historical messages

**Implementation Details:**
- **Summary Update Trigger:** After each message processing (in "Finalize" step)
- **Summary LLM Call:** Use efficient model (same as Router Model)
- **Summary Prompt:**
  ```
  Current Summary: [existing summary]
  New Messages: [messages since last summary]

  Update the summary to:
  1. Preserve important context from current summary
  2. Incorporate new information from recent messages
  3. Remove outdated/resolved topics
  4. Keep it concise (max 200 tokens)
  ```
- **Storage:** Redis key `channel:{channelId}:topic_summary`
- **Fallback:** If summary + recent messages still too large, truncate oldest messages first

**Token Budget Management:**
```
Total Budget: max_context_tokens (e.g., 100k tokens)

Allocation:
- System Message: ~500 tokens (fixed)
- Topic Summary: ~200-500 tokens (bounded)
- Chat History: ~50-100 tokens per message × max_chat_history_messages
- Retrieved Memories: ~100-200 tokens per memory × memory_retrieval_count
- LLM Processing Context: ~500-1000 tokens (tool outputs, etc.)
- Response Generation: Reserve ~2000 tokens for output

If approaching limit:
1. Reduce chat history messages (keep most recent)
2. Reduce retrieved memories (keep most relevant)
3. Truncate tool outputs if necessary
```

**Monitoring:**
- Track actual token usage per request
- Log warnings when approaching limits
- Adjust configuration parameters based on usage patterns

**Additional Considerations:**

1. **Summary Quality & Efficiency:**
   - Summary update can be combined with knowledge extraction in same LLM call
   - Use the same efficient Router Model for summary updates
   - Reduces overhead - one LLM call serves multiple purposes

2. **Summary Versioning:**
   - Keep last 2-3 summary versions in Redis
   - Allows "rolling back" if a summary loses important context
   - Storage: `channel:{channelId}:topic_summary:v-1`, `v-2`, `v-3`
   - Rotate versions: v-3 → v-2 → v-1 → discard oldest

3. **Conversation Breaks:**
   - Detect long gaps in messages (e.g., >2 hours)
   - Start fresh summary rather than updating old one
   - Archive old summary to Neo4j for long-term storage
   - Helps segment conversations naturally (morning discussion vs. afternoon discussion)

4. **Summary Metadata:**
   - Include timestamp of last update
   - Track message count covered by summary
   - Store range of message IDs included
   - Example:
     ```json
     {
       "summary": "Discussion about database choice...",
       "last_updated": "2025-10-01T14:30:00Z",
       "message_count": 25,
       "message_range": {
         "first": "msg_123",
         "last": "msg_148"
       }
     }
     ```

**✅ User Memory Controls:**

Users should have control over their data to ensure comfort and privacy. **No admin-level commands** - users manage their own data.

**1. `/forget-me` - Retroactive Memory Deletion**

**Purpose:** Remove all personal data and associations from the system

**What it does:**
- **Messages:** Convert author to "Anonymous" for all messages by this user
  - Preserves conversation flow but removes identity
  - Updates both Redis (recent) and Neo4j (long-term) storage
- **User-specific knowledge:** Delete all facts/preferences about this user
  - Query Neo4j for nodes with `userId` property
  - Delete User node and all RELATES_TO edges
- **Lookup requirement:** Must be able to query by Discord user ID
  - Neo4j: `MATCH (u:User {discordId: "123456"}) DETACH DELETE u`
  - Redis: `DEL user:{userId}:*`

**Implementation:**
```
1. User runs `/forget-me`
2. Bot confirms: "This will remove all memories about you. Continue? (yes/no)"
3. If confirmed:
   a. Query all messages by user ID → update author to "Anonymous"
   b. Query all user-specific facts → delete
   c. Delete user profile node
   d. Clear Redis cache for user
4. Respond: "Your data has been removed. You are now forgotten."
```

**Data Structure Requirements:**
- Messages must store `authorId` (Discord user ID) for lookup
- User facts must be tagged with `userId` for filtering
- Efficient indexing on `userId` for bulk operations

**2. `/spell-invisibility` - Proactive Privacy Mode**

**Purpose:** Prevent future data collection about this user (with a nerdy twist 🧙‍♂️)

**What it does:**
- **Marks user as "invisible"** in the system
- **Message processing:**
  - Messages from invisible users are authored as "Anonymous" immediately
  - Still processed for context (channel memory) but identity stripped
- **Knowledge extraction:**
  - After LLM extracts knowledge, filter out any facts about invisible users
  - Happens post-extraction to avoid biasing LLM prompt
  - Filter logic: "If fact.userId in invisibleUsers, discard"
- **Persistent setting:** Stored in Redis/database until user disables

**Implementation:**
```
1. User runs `/spell-invisibility`
2. Bot responds: "✨ You cast Invisibility! Your identity is now hidden from my memory."
3. Store: Redis SET user:{userId}:invisible true
4. On message intake:
   - Check if user is invisible
   - If yes: set author = "Anonymous" before processing
5. On knowledge extraction:
   - Extract all knowledge normally
   - Filter: Remove any facts where userId matches invisible users
   - Store only filtered knowledge
```

**Toggle off:**
- `/spell-invisibility off` or `/dispel-invisibility`
- Bot: "✨ The spell fades. I can remember you again."
- Remove from invisible users set

**Storage:**
- Redis: `user:{userId}:invisible` → boolean
- Redis Set: `invisible_users` → set of user IDs for quick lookup

**Benefits:**
- **User comfort:** Friends don't feel surveilled
- **Nerdy fun:** Thematic command naming
- **Flexible:** Can toggle on/off as needed
- **Efficient:** Post-processing filter avoids complex LLM prompting

**Edge Cases:**
- What if invisible user is mentioned by others?
  - Still extract facts from other users' messages
  - Just don't extract facts about the invisible user themselves
- What if invisible user wants to be remembered for specific things?
  - Could add `/spell-invisibility --except preferences` (future enhancement)

**✅ Privacy Considerations:**

**1. Data Retention Policies**

**Configurable per-server** with sensible defaults:

| Data Type | Default Retention | Rationale |
|-----------|------------------|-----------|
| **Messages** | 1 year | Most conversations don't need history beyond this |
| **Summaries** | 6 months | Conclusions typically become facts; summaries less needed |
| **Facts** | Indefinite | Most concrete data; naturally evolve as facts change |

**Implementation:**
- Configuration: `config/retention.json` or per-server settings
- Automatic cleanup job (daily cron):
  ```
  - Query messages older than retention period → delete
  - Query summaries older than retention period → delete
  - Facts: no automatic deletion (manual pruning only)
  ```
- Redis TTL for short-term data
- Neo4j queries for long-term cleanup

**Retention Configuration:**
```json
{
  "retention": {
    "messages_days": 365,
    "summaries_days": 180,
    "facts_days": -1  // -1 = indefinite
  }
}
```

**2. Sensitive Information Handling**

**Problem:** Users may accidentally share passwords, API keys, PII in chat

**Detection Strategy:**
- Use pattern matching and/or LLM classification during message processing
- Detect:
  - Passwords (common patterns: "password is...", "pw: ...")
  - API keys (format patterns: `sk-...`, `ghp_...`, long alphanumeric strings)
  - PII: Social Security Numbers, credit card numbers, phone numbers, email addresses
  - Secrets: Private keys, tokens, credentials

**Actions When Detected:**

1. **Do NOT store in memory**
   - Redact from message before storing
   - Skip knowledge extraction for this content
   - Mark message as containing sensitive data

2. **Redaction System**
   - Replace sensitive content with `[REDACTED]`
   - Store redacted version in memory
   - Example: "My password is hunter2" → "My password is [REDACTED]"

3. **Bot Warning Response**
   - Immediately respond to user (DM or reply)
   - Example: "⚠️ Warning: I detected what appears to be sensitive information (password/API key) in your message. I have NOT stored this in my memory. Please delete your message and rotate your credentials if they were real."
   - Suggest using Discord's spoiler tags or DMs for sensitive info

**Implementation:**
```
1. Message Intake → Sensitive Data Detection
2. If detected:
   a. Redact content before storing
   b. Send warning to user
   c. Log incident (for security audit)
   d. Skip normal knowledge extraction
3. Continue processing with redacted version
```

**Detection Methods:**
- **Regex patterns** for common formats (fast, deterministic)
- **LLM classification** as fallback (slower, more accurate)
- **Configurable sensitivity** (strict vs. lenient)

**3. Consent & Transparency**

**Bot Join Notification:**

When bot joins a new channel, send welcome message:

```
👋 Hello! I'm [Bot Name], an AI assistant for this server.

I can help with conversations, remember important information, and assist the community.

📊 What I collect:
• Recent messages (stored for 1 year)
• Conversation summaries (6 months)
• Facts and preferences (indefinitely)

🔒 Your privacy:
• Use `/forget-me` to delete all your data
• Use `/spell-invisibility` to prevent future data collection
• Use `/show-my-data` to see what I know about you

Questions? Ask a server admin or check our privacy policy: [link]
```

**Implementation:**
- Listen for `guildMemberAdd` event (when bot joins)
- Send message to system channel or first available text channel
- Store `channel:{channelId}:bot_introduced` flag to avoid repeating

**Privacy Policy:**
- Simple markdown document in repo
- Explains data collection, usage, retention
- Links to opt-out commands
- Updated as features change

**4. Data Access & Portability**

**`/show-my-data` Command**

**Purpose:** Let users see what the bot knows about them (transparency + fun)

**What it shows:**
```
📊 Your Data Summary

👤 User Profile:
• Discord ID: 123456789
• First seen: 2025-01-15
• Last active: 2025-10-01
• Invisibility: OFF

💬 Message Stats:
• Total messages stored: 342
• Channels active in: 5
• Date range: 2025-01-15 to 2025-10-01

🧠 Facts About You:
• Prefers Python over JavaScript
• Working on authentication feature
• Timezone: EST
• Enjoys D&D campaigns
[... up to 20 facts]

🔗 Relationships:
• Frequently discusses topics with: @Alice, @Bob
• Active in channels: #general, #dev, #dnd

⚙️ Privacy Settings:
• Invisibility: OFF
• Data retention: Default (1 year)

📥 Export: Use `/export-my-data` to download full JSON export
```

**Implementation:**
- Query Neo4j for user node and relationships
- Query Redis for recent activity
- Format as readable Discord embed
- Paginate if too long (multiple embeds)

**`/export-my-data` Command (Future Enhancement)**

**Purpose:** GDPR-style data export

**What it provides:**
- JSON file with all user data
- Downloadable via DM
- Includes: messages, facts, relationships, metadata
- **Not importable** to other servers (privacy/security)

**GDPR Compliance Explanation:**

**GDPR (General Data Protection Regulation)** is a European Union law that protects user privacy and data rights. Key requirements:

1. **Right to Access:** Users can request to see their data (`/show-my-data`)
2. **Right to Erasure:** Users can request deletion ("right to be forgotten") (`/forget-me`)
3. **Right to Portability:** Users can export their data (`/export-my-data`)
4. **Consent:** Users must be informed about data collection (join notification)
5. **Data Minimization:** Only collect necessary data
6. **Purpose Limitation:** Only use data for stated purposes
7. **Storage Limitation:** Don't keep data longer than needed (retention policies)

**Why it matters:**
- If any EU citizens use your bot, GDPR applies
- Even for friend groups, it's good practice
- Builds trust and transparency
- Many other regions have similar laws (CCPA in California, etc.)

**Your current design already covers most GDPR requirements:**
- ✅ Right to access (`/show-my-data`)
- ✅ Right to erasure (`/forget-me`)
- ✅ Consent & transparency (join notification)
- ✅ Data minimization (only store relevant info)
- ✅ Storage limitation (retention policies)
- ✅ Purpose limitation (clear use case)

**✅ Storage Strategy:**

**Phase 1 (MVP) - Redis Only:**
- Store recent messages per channel (sliding window)
- Store basic user interaction data
- Simple key-value structure
- Keys: `channel:{channelId}:messages`, `user:{userId}:recent`

**Phase 2 (Enhanced) - Add Neo4j + VectorDB:**
- **Neo4j Graph Database** with VectorDB plugin for Graph RAG
- **Graph Structure:**
  - Nodes: Users, Channels, Messages, Topics, Facts, Decisions
  - Edges: POSTED_IN, MENTIONED, RELATES_TO, DECIDED, DISCUSSED
  - Vector embeddings on message content, topics, facts
- **Benefits:**
  - Semantic search across historical conversations
  - Relationship tracking (who discussed what, when)
  - Topic evolution over time
  - Knowledge graph construction
- **Queries:**
  - "Find similar past discussions"
  - "What has Alice said about Python?"
  - "Show me all decisions related to authentication"

**💡 Knowledge Extraction & Management:**
- **Idea:** Extract and persist knowledge from conversations to improve context building
- **Potential Benefits:**
  - Better long-term memory beyond immediate conversation history 
  - Semantic search for relevant past discussions
  - User preferences and facts can be recalled
  - Reduces context window usage by retrieving only relevant information
- **Implementation Considerations:**
  - Add "Extract Knowledge" step in Process Response or Execute Actions phase
  - Store in vector database for RAG (e.g., Pinecone, Weaviate, or local with ChromaDB)
  - Context Builder queries knowledge base before building prompt
  - Could extract: user preferences, important facts, decisions made, action items, etc.
- **Extraction Timing Options:**
  - **Every message:** Most comprehensive but expensive (extra LLM calls/processing)
  - **Selective extraction:** Only extract when LLM flags something worth remembering
  - **Batch processing:** Periodically summarize conversations and extract in batches
- **Knowledge Types:**
  - User preferences ("I prefer Python over JavaScript")
  - Project/server context ("We're building a Discord bot")
  - Decisions made ("We decided to use Redis for caching")
  - Recurring questions/answers (FAQ-style)
  - User relationships/roles ("Alice is the project lead")
- **Questions:**
  - What knowledge should be extracted? (facts, preferences, decisions, summaries?)
  - When should extraction happen? (every message, periodically, on-demand?)
  - How long should knowledge be retained?
  - Should users be able to view/delete their stored knowledge?
  - What vector database should we use? (hosted vs. self-hosted)

---

### 4. Agent Capabilities & Actions
What actions should the agent be able to take beyond sending messages?

**Potential Capabilities:**
- [x] Send messages (text) - MVP
- [x] React with emojis - MVP
- [ ] Create/manage threads
- [ ] Pin/unpin messages
- [ ] Moderate content (delete messages, timeout users)
- [x] Query external APIs - MVP (via tool framework)
- [x] Maintain conversation memory/context - Covered in Topic 3
- [x] Execute commands or tools (function calling) - MVP
- [ ] Generate images
- [ ] Analyze images (multimodal)
- [ ] Voice channel interactions
- [ ] Schedule delayed actions
- [ ] Create polls or interactive components
- [ ] Text-to-Speech (TTS) - Future stretch goal

**Questions to Address:**
- ✅ Which capabilities are MVP vs. future enhancements?
- ✅ How do we structure the statechart to support multiple action types?
- ✅ Should actions be plugins/extensions?
- ✅ How do we handle permissions for different actions?

**Notes:**

**✅ MVP Capabilities:**

Core capabilities needed for initial functionality:

1. **Send Messages (Text)**
   - Primary output mechanism
   - Formatted responses with Discord markdown
   - Support for embeds (rich formatting)

2. **React with Emojis**
   - Adds personality and non-verbal communication
   - Can acknowledge messages without full response
   - Useful for sentiment (👍, ❤️, 🤔, etc.)

3. **Tool/Function Calling Framework**
   - Extensible system for LLM to invoke tools
   - Foundation for all other capabilities
   - See detailed design below

**✅ Tool/Function Calling Design:**

**Primary Use Cases:**

1. **Link Ingestion**
   - **Trigger:** User posts a URL (article, documentation, etc.)
   - **Process:**
     - Fetch and parse content from URL
     - Extract key information (title, summary, main points)
     - LLM evaluates: "Is this worth adding to global knowledge?"
     - If yes: Extract facts and store in Neo4j
     - If no: Just include in conversation context
   - **Tools needed:**
     - `fetch_url(url)` - Retrieve web content
     - `parse_article(html)` - Extract readable content
     - `evaluate_knowledge_value(content)` - LLM determines if worth storing

2. **Web Search**
   - **Trigger:** LLM needs information not in context
   - **Process:**
     - LLM identifies knowledge gap
     - Performs web search for relevant information
     - Incorporates findings into response
     - Could delegate to specialized research agent
   - **Tools needed:**
     - `web_search(query)` - Search the web (Google, DuckDuckGo, etc.)
     - `research_topic(topic)` - Delegate to research agent (future)

**Tool Framework Architecture:**

```typescript
interface Tool {
  name: string;
  description: string;
  parameters: JSONSchema;
  execute: (params: unknown) => Promise<ToolResult>;
}

interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

// Example tool definition
const fetchUrlTool: Tool = {
  name: "fetch_url",
  description: "Fetch and parse content from a URL",
  parameters: {
    type: "object",
    properties: {
      url: { type: "string", description: "URL to fetch" }
    },
    required: ["url"]
  },
  execute: async (params) => {
    // Implementation
  }
};
```

**LLM Tool Calling Flow:**

```
1. LLM Response includes tool calls:
   {
     "response": "Let me check that article...",
     "tool_calls": [
       {
         "tool": "fetch_url",
         "params": { "url": "https://example.com/article" }
       }
     ]
   }

2. Worker executes tool calls:
   - Validate tool exists
   - Execute tool with parameters
   - Collect results

3. Tool results added to context:
   - Include in "LLM Processing Context" layer
   - LLM sees results in next iteration

4. LLM processes results and responds:
   - May call more tools
   - Or provide final response to user
```

**✅ Action Architecture:**

**Design Principles:**

1. **Statechart-Driven**
   - Actions are part of the statechart workflow
   - States define when actions can be taken
   - Transitions triggered by action completion

2. **LLM-Driven Decisions**
   - LLM decides which actions to take
   - Based on conversation context and available tools
   - No direct user commands for actions (except governance commands)

3. **Governance Commands Exception**
   - User commands like `/forget-me`, `/spell-invisibility`, `/show-my-data`
   - These bypass LLM decision-making
   - Handled directly by command processor

**Statechart Integration:**

```xml
<state id="processResponse">
  <datamodel>
    <data id="llmResponse" />
    <data id="toolCalls" expr="[]" />
    <data id="toolResults" expr="[]" />
  </datamodel>

  <state id="checkForToolCalls">
    <transition cond="llmResponse.tool_calls.length > 0" target="executeTools" />
    <transition cond="llmResponse.tool_calls.length === 0" target="executeActions" />
  </state>

  <state id="executeTools">
    <!-- Worker executes each tool call -->
    <onentry>
      <assign location="toolResults" expr="executeTools(toolCalls)" />
    </onentry>
    <transition target="callLLMWithToolResults" />
  </state>

  <state id="callLLMWithToolResults">
    <!-- Call LLM again with tool results -->
    <transition target="checkForToolCalls" />
  </state>

  <state id="executeActions">
    <!-- Execute final actions (send message, react, etc.) -->
    <transition target="finalize" />
  </state>
</state>
```

**Action Types:**

1. **Communication Actions**
   - Send message
   - React with emoji
   - Edit previous message
   - Delete message (if bot sent it)

2. **Tool Actions**
   - Fetch URL
   - Web search
   - Query database
   - Call external API

3. **Memory Actions**
   - Store fact
   - Update summary
   - Extract knowledge

4. **Meta Actions**
   - Request more information
   - Defer response
   - Escalate to human

**✅ Permission Handling:**

**Strategy:** Log errors for debugging, assume bot has basic permissions

**Implementation:**
- Check Discord bot permissions before attempting actions
- If permission missing:
  - Log error with details (action, channel, required permission)
  - Graceful degradation where possible
    - Example: Can't react → send text response instead
    - Example: Can't send embed → send plain text
  - Don't crash or halt processing
- Assume bot has been configured with basic permissions:
  - Read Messages
  - Send Messages
  - Add Reactions
  - Read Message History
  - Embed Links

**Permission Check Pattern:**
```typescript
async function executeAction(action: Action) {
  const hasPermission = await checkPermission(action.requiredPermission);

  if (!hasPermission) {
    logger.error(`Missing permission for action: ${action.type}`, {
      channel: action.channelId,
      required: action.requiredPermission
    });

    // Try fallback if available
    if (action.fallback) {
      return executeAction(action.fallback);
    }

    return { success: false, error: 'Missing permission' };
  }

  return action.execute();
}
```

**💡 Open Questions in Context Window:**

**Excellent idea!** Adding an "Open Questions" section to the context window.

**Purpose:**
- Track questions that arise during conversation
- LLM can note questions that might be answered later
- Helps maintain conversation continuity
- Reduces redundant questions

**Implementation:**

Add to layered context structure:

```
┌─────────────────────────────────────────┐
│ System Message                          │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ Open Questions                          │  ← NEW
│ - Questions awaiting answers            │
│ - Uncertainties to resolve              │
│ - Topics to follow up on                │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ Current Topic Summary                   │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ Chat History                            │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ LLM Processing Context                  │
└─────────────────────────────────────────┘
```

**Open Questions Management:**

```json
{
  "open_questions": [
    {
      "question": "What database did we decide to use?",
      "asked_by": "Alice",
      "timestamp": "2025-10-01T14:30:00Z",
      "context": "Discussion about backend architecture",
      "status": "open"
    },
    {
      "question": "When is the deployment deadline?",
      "asked_by": "Bob",
      "timestamp": "2025-10-01T14:35:00Z",
      "context": "Project timeline discussion",
      "status": "answered",
      "answer": "October 15th",
      "answered_at": "2025-10-01T14:40:00Z"
    }
  ]
}
```

**LLM Instructions for Open Questions:**

Include in system prompt:
```
## Open Questions Tracking

You maintain a list of open questions from the conversation.

When processing messages:
1. Check if any open questions are answered → mark as resolved
2. Identify new questions that arise → add to open questions
3. If you need information to answer a question, note it as open
4. Periodically review open questions and attempt to answer them

Format:
- Add: "OPEN_QUESTION: [question text]"
- Resolve: "RESOLVE_QUESTION: [question text] | ANSWER: [answer]"
```

**Benefits:**
- Better conversation continuity
- Reduces "I already asked that" frustration
- LLM can proactively answer questions when info becomes available
- Helps with context management (know what's still unresolved)

**Storage:**
- Redis: `channel:{channelId}:open_questions`
- Expire after 24 hours or when resolved
- Include in context window when relevant

**🎯 Future Capability: Text-to-Speech (TTS)**

**Use Case: AI Racing Engineer**

A specialized, niche use case that demonstrates the bot's extensibility:

**Scenario:**
- User is playing a sim racing game (iRacing, Assetto Corsa, etc.)
- Bot connects to game's telemetry API
- Provides real-time voice feedback like a racing engineer
- Examples:
  - "Tire temperatures are optimal"
  - "You're losing time in sector 2"
  - "Fuel is good for 12 more laps"
  - "Gap to car ahead is 2.3 seconds"

**Technical Requirements:**

1. **Voice Channel Integration**
   - Bot joins voice channel
   - Streams TTS audio to voice channel
   - Low latency for real-time feedback

2. **TTS Engine Options**
   - Discord.js voice support
   - External TTS services:
     - ElevenLabs (high quality, realistic)
     - Google Cloud TTS
     - Azure Speech Services
     - OpenAI TTS API
   - Local TTS (Piper, Coqui TTS) for low latency

3. **Game Telemetry Integration**
   - Tool: `fetch_telemetry(game_api_url)`
   - Parse telemetry data (speed, RPM, tire temps, fuel, lap times)
   - LLM analyzes data and generates insights
   - Convert insights to speech

4. **Real-Time Processing**
   - Telemetry updates frequently (10-60 Hz)
   - LLM needs to process and respond quickly
   - May need specialized "racing engineer" prompt/model
   - Prioritize critical information (warnings, strategy)

**Implementation Approach:**

```typescript
// Racing Engineer Tool
const racingEngineerTool: Tool = {
  name: "analyze_telemetry",
  description: "Analyze racing telemetry and provide engineering feedback",
  parameters: {
    type: "object",
    properties: {
      telemetry_url: { type: "string" },
      focus_areas: {
        type: "array",
        items: { type: "string" },
        description: "Areas to focus on: tires, fuel, pace, damage"
      }
    }
  },
  execute: async (params) => {
    const telemetry = await fetchTelemetry(params.telemetry_url);
    return analyzeTelemetry(telemetry, params.focus_areas);
  }
};

// TTS Action
interface TTSAction extends Action {
  type: "speak";
  text: string;
  voice_channel_id: string;
  priority: "normal" | "urgent"; // Urgent interrupts current speech
}
```

**Workflow:**

```
1. User: "/racing-engineer start"
2. Bot joins voice channel
3. Loop:
   a. Fetch telemetry from game API
   b. LLM analyzes telemetry
   c. If noteworthy: Generate speech text
   d. Convert to audio (TTS)
   e. Stream to voice channel
   f. Wait for next telemetry update
4. User: "/racing-engineer stop"
5. Bot leaves voice channel
```

**Challenges:**

- **Latency:** Need fast LLM inference + TTS generation
  - Solution: Use smaller, faster models for racing engineer
  - Pre-generate common phrases
  - Stream TTS audio as it's generated

- **Information Overload:** Don't spam driver with constant updates
  - Solution: LLM filters for important/actionable information
  - Configurable verbosity levels
  - Priority system (critical warnings vs. nice-to-know)

- **Context Awareness:** Remember previous telemetry to detect trends
  - Solution: Include recent telemetry history in context
  - Track lap-over-lap improvements/degradation

**Why This Is Cool:**

- Demonstrates bot's versatility beyond chat
- Real-time, voice-based interaction
- Integration with external systems (game APIs)
- Specialized domain knowledge (racing strategy)
- Could be adapted for other real-time scenarios:
  - Fitness coaching during workouts
  - Cooking assistant while hands are busy
  - Gaming companion for other games

**Future Enhancements:**

- Voice commands to bot (Speech-to-Text)
- Multi-language support
- Customizable voice/personality
- Strategy recommendations (pit stop timing, tire choice)
- Post-race analysis and debriefing

---

### 5. Observability & Control
What visibility and control mechanisms do we need?

**Observability:**
- [ ] Dashboard to see active jobs/workers
- [ ] Metrics and analytics (response times, success rates, etc.)
- [ ] Conversation history viewer
- [ ] Error tracking and alerting
- [ ] LLM usage and cost tracking
- [ ] Worker health monitoring
- [ ] Personality radar chart visualization

**Control:**
- [ ] Ability to pause/resume the agent
- [ ] Admin commands via Discord
- [ ] Configuration hot-reloading
- [ ] Manual job injection/cancellation
- [ ] Worker scaling controls
- [ ] Rate limiting controls
- [ ] Personality adjustment commands/UI

**Questions to Address:**
- ✅ Should we build a web dashboard or use existing tools?
- ✅ What metrics are most important to track?
- ✅ How do we expose admin controls securely?
- ✅ Should we integrate with monitoring services (Prometheus, Grafana, etc.)?

**Notes:**

**✅ Observability Architecture:**

**Access & Authentication:**
- **Web Interface:** Protected by OAuth2 (Authentik)
- **Authentication:** JWT cookies from OAuth2 provider
- **Authorization:** Server admins only (configurable via Authentik)
- **No Discord slash commands** for monitoring/control (security concern)

**Monitoring Stack:**

1. **Prometheus + Grafana**
   - Prometheus for metrics collection
   - Grafana for visualization and dashboards
   - Alerting for critical issues
   - Industry-standard, well-supported

2. **Structured Logging (JSON Lines)**
   - All logs in JSON Lines format (newline-delimited JSON)
   - Easy to parse and analyze
   - Can be ingested by log analysis tools
   - Future: AI analysis of logs for insights

3. **Custom Web Dashboard**
   - Built with Express (already in stack)
   - OAuth2 integration (Authentik)
   - Real-time metrics display
   - Control interface for admin actions

**Metrics to Track:**

**System Health:**
```typescript
// Prometheus metrics
worker_pool_size{status="active|idle|busy"} // Number of workers by status
job_queue_length // Current jobs waiting
job_queue_age_seconds // Oldest job wait time
redis_connection_status{instance="main"} // 1 = connected, 0 = disconnected
llm_api_availability{provider="ollama|digitalocean"} // 1 = up, 0 = down
```

**Performance:**
```typescript
message_processing_duration_seconds{stage="intake|router|llm|action"} // Histogram
llm_call_duration_seconds{provider="ollama|digitalocean",model="..."} // Histogram
job_success_rate // Success vs. failure ratio
job_failure_total{reason="timeout|error|permission"} // Counter by failure type
queue_wait_time_seconds // Time jobs spend in queue
```

**Usage & Costs:**
```typescript
llm_api_calls_total{provider="...",model="...",type="chat|generate|embed"} // Counter
llm_tokens_used_total{provider="...",model="...",type="prompt|completion"} // Counter
llm_estimated_cost_dollars{provider="...",model="..."} // Gauge (calculated)
messages_processed_total{channel="...",response_type="send|react|none"} // Counter
active_channels_total // Number of channels with recent activity
active_users_total // Number of users interacting
```

**Errors & Issues:**
```typescript
errors_total{type="llm_timeout|permission|redis|unknown"} // Counter
llm_call_failures_total{provider="...",error_type="..."} // Counter
permission_errors_total{action="react|send|embed"} // Counter
sensitive_data_detected_total // Counter (from Topic 3)
```

**AI-Friendly Metrics:**

To enable AI analysis and self-improvement:

```typescript
// Conversation quality metrics
conversation_length_messages{channel="..."} // How long conversations last
bot_participation_ratio{channel="..."} // Bot messages / total messages
response_trigger_distribution{trigger="mention|question|context"} // What causes responses
personality_effectiveness{trait="...",outcome="positive|negative"} // Track personality impact

// Knowledge extraction metrics
knowledge_extracted_total{type="fact|preference|decision"} // What's being learned
knowledge_retrieval_relevance{score="0-1"} // How relevant retrieved knowledge is
topic_summary_quality{method="manual_review|llm_eval"} // Summary effectiveness

// Router decision metrics
router_decision_accuracy{decision="respond|observe",outcome="correct|incorrect"} // Track router quality
router_confidence_vs_outcome // Correlation between confidence and correctness
```

**Structured Logging (JSON Lines):**

**Log Format:**
```json
{"timestamp":"2025-10-01T14:30:00.000Z","level":"info","service":"worker","worker_id":"worker-123","message":"Processing job","job_id":"job-456","channel_id":"789","user_id":"012"}
{"timestamp":"2025-10-01T14:30:01.234Z","level":"debug","service":"llm-client","provider":"digitalocean","model":"gpt-4","message":"LLM call started","job_id":"job-456","prompt_tokens":150}
{"timestamp":"2025-10-01T14:30:03.567Z","level":"info","service":"llm-client","provider":"digitalocean","model":"gpt-4","message":"LLM call completed","job_id":"job-456","prompt_tokens":150,"completion_tokens":75,"duration_ms":2333,"cost_usd":0.0045}
{"timestamp":"2025-10-01T14:30:04.000Z","level":"error","service":"discord","message":"Permission error","action":"add_reaction","channel_id":"789","required_permission":"ADD_REACTIONS","job_id":"job-456"}
```

**Log Levels:**
- `error`: Failures, exceptions, critical issues
- `warn`: Potential problems, degraded performance
- `info`: Important events (job started/completed, LLM calls)
- `debug`: Detailed information for debugging
- `trace`: Very verbose, typically disabled in production

**Log Enrichment:**
- Every log includes `timestamp`, `level`, `service`
- Context-specific fields (job_id, user_id, channel_id, etc.)
- Correlation IDs to trace requests across services
- Performance metrics (duration_ms, tokens, cost)

**Log Analysis (Future):**
- Ingest logs into analysis tools (Elasticsearch, Loki, etc.)
- AI agent analyzes logs to find patterns
- Suggests optimizations or identifies issues
- Example: "Router Model is frequently wrong about questions - consider adjusting prompt"

**Web Dashboard Features:**

**Overview Page:**
- System health status (all green/red indicators)
- Current worker pool status
- Job queue length and age
- Recent error count
- Today's LLM cost

**Metrics Page:**
- Grafana embedded dashboards
- Real-time charts (response times, success rates)
- Historical trends (daily/weekly/monthly)
- Cost tracking over time

**Personality Page:**
- Radar chart visualization (per server/channel)
- Adjustment controls
- Preset selection
- History of personality changes

**Logs Page:**
- Searchable log viewer
- Filter by level, service, time range
- Correlation ID tracking
- Export logs for analysis

**Control Page:**
- Pause/resume bot
- Clear job queue
- Restart workers
- Adjust configuration (response threshold, context limits)
- Emergency stop button

**Implementation:**

```typescript
// Express routes (protected by OAuth2 middleware)
app.get('/dashboard', authenticateOAuth2, (req, res) => {
  // Render dashboard
});

app.get('/api/metrics', authenticateOAuth2, (req, res) => {
  // Return current metrics
});

app.post('/api/control/pause', authenticateOAuth2, authorizeAdmin, (req, res) => {
  // Pause bot
});

// OAuth2 middleware
function authenticateOAuth2(req, res, next) {
  // Verify JWT cookie from Authentik
  const token = req.cookies.jwt;
  if (!token || !verifyToken(token)) {
    return res.redirect('/auth/login');
  }
  next();
}

function authorizeAdmin(req, res, next) {
  // Check if user has admin role
  if (!req.user.roles.includes('admin')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}
```

**Prometheus Integration:**

```typescript
// Prometheus client setup
import promClient from 'prom-client';

// Create metrics
const jobQueueLength = new promClient.Gauge({
  name: 'job_queue_length',
  help: 'Number of jobs in queue'
});

const messageProcessingDuration = new promClient.Histogram({
  name: 'message_processing_duration_seconds',
  help: 'Time to process a message',
  labelNames: ['stage'],
  buckets: [0.1, 0.5, 1, 2, 5, 10]
});

const llmTokensUsed = new promClient.Counter({
  name: 'llm_tokens_used_total',
  help: 'Total LLM tokens used',
  labelNames: ['provider', 'model', 'type']
});

// Expose metrics endpoint
app.get('/metrics', (req, res) => {
  res.set('Content-Type', promClient.register.contentType);
  res.end(promClient.register.metrics());
});

// Update metrics in code
jobQueueLength.set(await getJobQueueLength());
messageProcessingDuration.labels('llm').observe(duration);
llmTokensUsed.labels('digitalocean', 'gpt-4', 'prompt').inc(tokens);
```

**Alerting Rules (Grafana/Prometheus):**

```yaml
groups:
  - name: discord_agent_alerts
    interval: 30s
    rules:
      - alert: HighJobQueueLength
        expr: job_queue_length > 50
        for: 5m
        annotations:
          summary: "Job queue is backing up"

      - alert: HighErrorRate
        expr: rate(errors_total[5m]) > 0.1
        for: 2m
        annotations:
          summary: "Error rate is elevated"

      - alert: LLMAPIDown
        expr: llm_api_availability == 0
        for: 1m
        annotations:
          summary: "LLM API is unavailable"

      - alert: HighDailyCost
        expr: increase(llm_estimated_cost_dollars[24h]) > 10
        annotations:
          summary: "Daily LLM cost exceeded $10"
```

**Benefits:**

- **Security:** OAuth2 protects sensitive controls
- **Visibility:** Comprehensive metrics and logs
- **AI-Friendly:** Structured data enables AI analysis
- **Scalability:** Prometheus/Grafana handle large volumes
- **Flexibility:** Can add new metrics easily
- **Self-Improvement:** AI can analyze its own performance

---

### 6. StateChart Self-Modification & Evolution
How can the bot improve itself by modifying its own StateChart?

**Core Concept:**
The StateChart library uses plain-text XML (not code like LangChain), which means an LLM can read, understand, and generate new versions of the StateChart to self-improve over time.

**Questions to Address:**
- How do we safely allow the bot to modify its own behavior?
- What metrics indicate that a StateChart change improved performance?
- How do we version and rollback StateChart changes?
- What parts of the StateChart should be modifiable vs. locked?
- How do we test new StateCharts before deploying them?
- Should changes be automatic or require human approval?

**Notes:**

**💡 Self-Improvement Vision:**

The bot analyzes its own performance metrics and conversation outcomes, then generates modified StateCharts to improve:
- Process flows (add/remove/reorder states)
- Prompts (adjust system messages, personality descriptions)
- Decision logic (improve routing conditions)
- Tool usage patterns (when to call which tools)

**Key Advantages of XML-Based StateCharts:**

1. **LLM-Readable:** Plain text, structured, easy for LLMs to understand
2. **LLM-Writable:** LLMs can generate valid XML modifications
3. **Versionable:** Git-friendly, easy to diff and track changes
4. **Testable:** Can validate XML structure before deployment
5. **Rollback-Friendly:** Easy to revert to previous versions

**Contrast with Code-Based Approaches (LangChain):**
- Code changes require compilation, testing, deployment
- Harder for LLMs to generate safe, valid code
- More risk of breaking changes
- Slower iteration cycle

**Self-Modification Architecture:**

```
┌─────────────────────────────────────────┐
│ 1. Performance Monitoring               │
│    - Track metrics (Topic 5)            │
│    - Identify areas for improvement     │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ 2. Analysis & Proposal                  │
│    - LLM analyzes metrics + logs        │
│    - Identifies improvement opportunity │
│    - Generates proposed StateChart mod  │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ 3. Validation & Testing                 │
│    - Validate XML structure             │
│    - Run simulated conversations        │
│    - Compare metrics to baseline        │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ 4. Approval (Human or Automatic)        │
│    - Review proposed changes            │
│    - Approve or reject                  │
└─────────────────────────────────────────┘
           ↓
┌─────────────────────────────────────────┐
│ 5. Deployment & Monitoring              │
│    - Version and deploy new StateChart  │
│    - Monitor impact on metrics          │
│    - Rollback if performance degrades   │
└─────────────────────────────────────────┘
```

**✅ Modification Limits:**

To prevent the bot from making wild changes that break the system, we enforce strict modification limits:

**Modification Zones (XML Structure):**

```xml
<scxml>
  <!-- LOCKED: Core structure cannot be modified -->
  <datamodel>
    <!-- MODIFIABLE: Configuration values -->
    <data id="response_threshold">0.7</data>
    <data id="max_context_tokens">2000</data>

    <!-- LOCKED: Critical security/privacy settings -->
    <data id="data_retention_days" locked="true">365</data>
    <data id="require_consent" locked="true">true</data>
  </datamodel>

  <state id="initial">
    <!-- LOCKED: Core states cannot be removed -->
    <!-- MODIFIABLE: Transitions between states -->
    <transition event="message" target="router" />
  </state>

  <state id="router">
    <!-- MODIFIABLE: Router prompt -->
    <datamodel>
      <data id="router_prompt">
        You are a router agent...
      </data>
    </datamodel>

    <!-- LOCKED: Core routing logic structure -->
    <transition event="should_respond" target="buildContext" />
    <transition event="should_observe" target="observe" />
  </state>

  <state id="callLLM">
    <!-- MODIFIABLE: System prompt -->
    <datamodel>
      <data id="system_prompt">
        You are a helpful assistant...
      </data>
    </datamodel>

    <!-- LOCKED: LLM call mechanism -->
    <invoke src="llm-client" />
  </state>
</scxml>
```

**✅ Cost-Based Modification System:**

Instead of hard limits, use a "cost" system where changes accumulate weight based on complexity and risk. The total cost determines the version bump type.

**Change Costs:**

```typescript
interface ChangeCosts {
  // State modifications
  states: {
    add_root_state: 1.0,           // Adding a new root-level state
    add_nested_state: 0.5,         // Adding a state inside another state
    remove_state: 3.0,             // Removing a state (very risky!)
    rename_state: 0.3,             // Renaming a state
    modify_state_logic: 0.7        // Changing what a state does
  },

  // Transition modifications
  transitions: {
    add_transition: 0.4,           // Adding a new transition
    remove_transition: 1.5,        // Removing a transition (risky!)
    modify_condition: 0.6,         // Changing transition condition
    change_target: 0.8             // Changing where transition goes
  },

  // Prompt modifications
  prompts: {
    minor_edit: 0.1,               // < 100 characters changed
    moderate_edit: 0.3,            // 100-500 characters changed
    major_rewrite: 2.0             // > 500 characters changed (significant impact on LLM behavior)
  },

  // Configuration modifications (low risk)
  configuration: {
    adjust_threshold: 0.2,         // Adjusting numeric thresholds
    adjust_limit: 0.2,             // Adjusting limits (tokens, etc.)
    change_behavior: 0.5           // Changing behavioral flags
  },

  // Data model modifications
  datamodel: {
    add_variable: 0.3,             // Adding new variable
    remove_variable: 1.0,          // Removing variable (risky!)
    modify_initial_value: 0.2      // Changing default value
  },

  // Invocation modifications (high risk)
  invocations: {
    add_invoke: 1.5,               // Adding new service invocation
    remove_invoke: 3.0,            // Removing invocation (very risky!)
    modify_invoke_params: 0.8      // Changing invocation parameters
  },

  // Error handling modifications (high risk)
  error_handling: {
    add_error_handler: 0.8,
    remove_error_handler: 2.5,
    modify_error_handler: 1.0
  }
}

// Version bump thresholds based on total cost
interface VersionThresholds {
  patch: { min: 0.1, max: 3.0 },      // Small changes, low risk
  minor: { min: 3.0, max: 8.0 },      // Moderate changes, some new functionality
  major: { min: 8.0, max: 15.0 },     // Significant changes, potential breaking
  experimental: { min: 15.0, max: Infinity }  // Radical changes, high risk
}
```

**Cost Calculation:**

```typescript
interface ChangeAnalysis {
  changes: DetectedChange[];
  total_cost: number;
  version_type: 'patch' | 'minor' | 'major' | 'experimental';
  risk_level: 'low' | 'moderate' | 'high' | 'extreme';
  breakdown: {
    states: number;
    transitions: number;
    prompts: number;
    configuration: number;
    datamodel: number;
    invocations: number;
    error_handling: number;
  };
}

function calculateChangeCost(
  original: XMLDocument,
  modified: XMLDocument,
  costs: ChangeCosts
): ChangeAnalysis {

  const changes = detectChanges(original, modified);
  const breakdown = {
    states: 0,
    transitions: 0,
    prompts: 0,
    configuration: 0,
    datamodel: 0,
    invocations: 0,
    error_handling: 0
  };

  for (const change of changes) {
    let cost = 0;

    switch (change.type) {
      case 'state':
        if (change.action === 'add') {
          cost = change.is_nested
            ? costs.states.add_nested_state
            : costs.states.add_root_state;
        } else if (change.action === 'remove') {
          cost = costs.states.remove_state;
        } else if (change.action === 'modify') {
          cost = costs.states.modify_state_logic;
        }
        breakdown.states += cost;
        break;

      case 'transition':
        if (change.action === 'add') {
          cost = costs.transitions.add_transition;
        } else if (change.action === 'remove') {
          cost = costs.transitions.remove_transition;
        } else if (change.action === 'modify_condition') {
          cost = costs.transitions.modify_condition;
        } else if (change.action === 'change_target') {
          cost = costs.transitions.change_target;
        }
        breakdown.transitions += cost;
        break;

      case 'prompt':
        const charsDiff = Math.abs(
          (change.new_value?.length || 0) - (change.old_value?.length || 0)
        );
        if (charsDiff < 100) {
          cost = costs.prompts.minor_edit;
        } else if (charsDiff < 500) {
          cost = costs.prompts.moderate_edit;
        } else {
          cost = costs.prompts.major_rewrite;
        }
        breakdown.prompts += cost;
        break;

      case 'config':
        cost = costs.configuration.adjust_threshold;
        breakdown.configuration += cost;
        break;

      case 'datamodel':
        if (change.action === 'add') {
          cost = costs.datamodel.add_variable;
        } else if (change.action === 'remove') {
          cost = costs.datamodel.remove_variable;
        } else {
          cost = costs.datamodel.modify_initial_value;
        }
        breakdown.datamodel += cost;
        break;

      case 'invocation':
        if (change.action === 'add') {
          cost = costs.invocations.add_invoke;
        } else if (change.action === 'remove') {
          cost = costs.invocations.remove_invoke;
        } else {
          cost = costs.invocations.modify_invoke_params;
        }
        breakdown.invocations += cost;
        break;

      case 'error_handler':
        if (change.action === 'add') {
          cost = costs.error_handling.add_error_handler;
        } else if (change.action === 'remove') {
          cost = costs.error_handling.remove_error_handler;
        } else {
          cost = costs.error_handling.modify_error_handler;
        }
        breakdown.error_handling += cost;
        break;
    }

    change.cost = cost;
  }

  const total_cost = Object.values(breakdown).reduce((sum, val) => sum + val, 0);

  // Determine version type based on total cost
  let version_type: 'patch' | 'minor' | 'major' | 'experimental';
  let risk_level: 'low' | 'moderate' | 'high' | 'extreme';

  if (total_cost < 3.0) {
    version_type = 'patch';
    risk_level = 'low';
  } else if (total_cost < 8.0) {
    version_type = 'minor';
    risk_level = 'moderate';
  } else if (total_cost < 15.0) {
    version_type = 'major';
    risk_level = 'high';
  } else {
    version_type = 'experimental';
    risk_level = 'extreme';
  }

  return {
    changes,
    total_cost,
    version_type,
    risk_level,
    breakdown
  };
}
```

**Example Cost Calculations:**

**Example 1: Patch (Cost = 0.3)**
```typescript
// Change: Adjust router prompt to better detect questions
Changes:
- Modify router_prompt: +200 characters → Cost: 0.3 (moderate_edit)

Total Cost: 0.3
Version Type: PATCH (v1.0.0 → v1.0.1)
Risk Level: Low
```

**Example 2: Minor (Cost = 4.2)**
```typescript
// Change: Add "context validation" state between router and LLM
Changes:
- Add nested state 'validateContext' → Cost: 0.5
- Add transition from 'router' to 'validateContext' → Cost: 0.4
- Add transition from 'validateContext' to 'callLLM' → Cost: 0.4
- Modify router transition target → Cost: 0.8
- Add datamodel variable 'min_context_quality' → Cost: 0.3
- Modify system prompt to explain validation → Cost: 0.3 (minor_edit)
- Add error handler for validation failure → Cost: 0.8
- Modify condition on existing transition → Cost: 0.6

Total Cost: 4.1
Version Type: MINOR (v1.0.0 → v1.1.0)
Risk Level: Moderate
```

**Example 3: Major (Cost = 11.8)**
```typescript
// Change: Restructure flow to add parallel processing
Changes:
- Add root state 'parallelProcessor' → Cost: 1.0
- Add nested state 'processA' → Cost: 0.5
- Add nested state 'processB' → Cost: 0.5
- Add 6 new transitions → Cost: 2.4 (6 × 0.4)
- Modify 4 existing transitions → Cost: 2.4 (4 × 0.6)
- Add new invocation for parallel processing → Cost: 1.5
- Modify system prompt significantly → Cost: 2.0 (major_rewrite)
- Add 3 datamodel variables → Cost: 0.9 (3 × 0.3)
- Modify error handling logic → Cost: 1.0

Total Cost: 11.8
Version Type: MAJOR (v1.0.0 → v2.0.0)
Risk Level: High
```

**Example 4: Experimental (Cost = 21.0)**
```typescript
// Change: Complete redesign of state flow
Changes:
- Add 3 root states → Cost: 3.0
- Remove 1 existing state → Cost: 3.0 (updated cost)
- Add 8 nested states → Cost: 4.0 (8 × 0.5)
- Remove 2 transitions → Cost: 3.0 (2 × 1.5)
- Add 10 new transitions → Cost: 4.0 (10 × 0.4)
- Add 2 new invocations → Cost: 3.0 (2 × 1.5)
- Major prompt rewrites → Cost: 6.0 (3 × 2.0, updated cost)
- Modify error handlers → Cost: 2.0 (2 × 1.0)

Total Cost: 28.0
Version Type: EXPERIMENTAL (v1.0.0 → v1.0.0-experimental.1)
Risk Level: Extreme
```

**Approval Requirements by Version Type:**

```typescript
interface ApprovalRequirements {
  patch: {
    human_approval: true,           // Still require approval (MVP)
    testing_required: 'basic',      // Run against 100 test conversations
    rollout_strategy: 'immediate',  // Can deploy to all servers at once
    monitoring_period: '24h',       // Monitor for 24 hours
    auto_rollback_threshold: 0.1    // Rollback if 10% degradation
  },

  minor: {
    human_approval: true,
    testing_required: 'standard',   // Run against 500 test conversations
    rollout_strategy: 'gradual',    // 10% → 50% → 100%
    monitoring_period: '72h',       // Monitor for 3 days
    auto_rollback_threshold: 0.05   // Rollback if 5% degradation
  },

  major: {
    human_approval: true,
    testing_required: 'extensive',  // Run against all 1000 test conversations
    rollout_strategy: 'gradual',    // 5% → 25% → 50% → 100%
    monitoring_period: '7d',        // Monitor for 1 week
    auto_rollback_threshold: 0.02,  // Rollback if 2% degradation
    require_explicit_confirmation: true  // Extra confirmation step
  },

  experimental: {
    human_approval: true,
    testing_required: 'extensive',
    rollout_strategy: 'opt-in',     // Only deploy to servers that opt-in
    monitoring_period: '14d',       // Monitor for 2 weeks
    auto_rollback_threshold: 0.01,  // Rollback if 1% degradation
    require_explicit_confirmation: true,
    warning: 'This is an experimental change with high risk'
  }
}
```

**Cost Caps:**

To prevent extremely risky changes, certain categories have maximum cost limits:

```
Cost Caps:
  - error_handling: Max 5.0 per proposal
  - invocations: Max 5.0 per proposal
  - total_removals: Max 5.0 per proposal
  - total_proposal: Max 20.0 (prevents experimental+ changes)
```

These caps prevent the AI from generating proposals that are too radical or risky.

**Validation Process:**

```typescript
async function validateModifications(
  originalXML: string,
  modifiedXML: string,
  limits: ModificationLimits
): Promise<ValidationResult> {

  const original = parseXML(originalXML);
  const modified = parseXML(modifiedXML);

  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Check locked sections
  for (const lockedState of limits.locked_sections.core_states) {
    if (!hasState(modified, lockedState)) {
      errors.push(`Locked state '${lockedState}' was removed`);
    }
  }

  // 2. Check structural limits
  const newStates = countNewStates(original, modified);
  if (newStates > limits.structural_limits.max_new_states) {
    errors.push(`Too many new states: ${newStates} (max: ${limits.structural_limits.max_new_states})`);
  }

  const totalStates = countStates(modified);
  if (totalStates > limits.structural_limits.max_total_states) {
    errors.push(`Too many total states: ${totalStates} (max: ${limits.structural_limits.max_total_states})`);
  }

  // 3. Check reachability
  if (limits.allowed_modifications.transitions.must_maintain_reachability) {
    const unreachableStates = findUnreachableStates(modified);
    if (unreachableStates.length > 0) {
      errors.push(`Unreachable states: ${unreachableStates.join(', ')}`);
    }
  }

  // 4. Check for infinite loops
  const infiniteLoops = detectInfiniteLoops(modified);
  if (infiniteLoops.length > 0) {
    errors.push(`Potential infinite loops detected: ${infiniteLoops.join(', ')}`);
  }

  // 5. Check configuration bounds
  for (const [key, bounds] of Object.entries(limits.allowed_modifications.configuration)) {
    const value = getConfigValue(modified, key);
    if (value < bounds.min || value > bounds.max) {
      errors.push(`${key} out of bounds: ${value} (allowed: ${bounds.min}-${bounds.max})`);
    }
  }

  // 6. Check change rate limits
  const linesChanged = countLinesChanged(originalXML, modifiedXML);
  if (linesChanged > limits.rate_limits.max_lines_changed) {
    errors.push(`Too many lines changed: ${linesChanged} (max: ${limits.rate_limits.max_lines_changed})`);
  }

  // 7. Check XML size
  const sizeKB = Buffer.byteLength(modifiedXML, 'utf8') / 1024;
  if (sizeKB > limits.structural_limits.max_xml_size_kb) {
    errors.push(`XML too large: ${sizeKB}KB (max: ${limits.structural_limits.max_xml_size_kb}KB)`);
  }

  // 8. Validate all expressions
  const invalidExpressions = validateExpressions(modified);
  if (invalidExpressions.length > 0) {
    errors.push(`Invalid expressions: ${invalidExpressions.join(', ')}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    changes_detected: detectChanges(original, modified)
  };
}
```

**Change Detection:**

```typescript
interface DetectedChange {
  type: 'prompt' | 'config' | 'transition' | 'state' | 'condition';
  location: string;  // XPath to changed element
  old_value?: string;
  new_value?: string;
  risk_level: 'low' | 'moderate' | 'high';
}

function detectChanges(original: XMLDocument, modified: XMLDocument): DetectedChange[] {
  const changes: DetectedChange[] = [];

  // Compare prompts
  const originalPrompts = extractPrompts(original);
  const modifiedPrompts = extractPrompts(modified);

  for (const [key, oldValue] of Object.entries(originalPrompts)) {
    const newValue = modifiedPrompts[key];
    if (newValue && newValue !== oldValue) {
      changes.push({
        type: 'prompt',
        location: `/scxml/state[@id='...']/datamodel/data[@id='${key}']`,
        old_value: oldValue,
        new_value: newValue,
        risk_level: 'low'
      });
    }
  }

  // Compare configuration
  const originalConfig = extractConfig(original);
  const modifiedConfig = extractConfig(modified);

  for (const [key, oldValue] of Object.entries(originalConfig)) {
    const newValue = modifiedConfig[key];
    if (newValue && newValue !== oldValue) {
      changes.push({
        type: 'config',
        location: `/scxml/datamodel/data[@id='${key}']`,
        old_value: String(oldValue),
        new_value: String(newValue),
        risk_level: 'low'
      });
    }
  }

  // Compare transitions (more complex)
  const transitionChanges = compareTransitions(original, modified);
  changes.push(...transitionChanges);

  // Compare states
  const stateChanges = compareStates(original, modified);
  changes.push(...stateChanges);

  return changes;
}
```

**Example: Blocked Modification Attempt:**

```typescript
// Bot tries to remove core state
const proposal = {
  xml_content: `
    <scxml>
      <!-- Removed 'router' state - THIS WILL BE REJECTED -->
      <state id="initial">
        <transition event="message" target="callLLM" />
      </state>
    </scxml>
  `
};

const validation = await validateModifications(
  currentVersion.xml_content,
  proposal.xml_content,
  modificationLimits
);

// Result:
{
  valid: false,
  errors: [
    "Locked state 'router' was removed",
    "Direct transition from 'initial' to 'callLLM' bypasses required routing logic"
  ],
  warnings: [],
  changes_detected: []
}

// Proposal is automatically rejected
await db.updateProposal(proposal.id, {
  status: 'rejected',
  rejection_reason: 'Validation failed: Attempted to modify locked sections'
});
```

**Example: Allowed Modification:**

```typescript
// Bot adjusts router prompt to improve question detection
const proposal = {
  xml_content: `
    <scxml>
      <state id="router">
        <datamodel>
          <data id="router_prompt">
            You are a router agent. Pay special attention to questions,
            including indirect questions like "I wonder if..." or "Anyone know...".

            Respond with:
            - "respond" if the message is a question or needs bot input
            - "observe" if the message is just conversation
          </data>
        </datamodel>
      </state>
    </scxml>
  `
};

const validation = await validateModifications(
  currentVersion.xml_content,
  proposal.xml_content,
  modificationLimits
);

// Result:
{
  valid: true,
  errors: [],
  warnings: [],
  changes_detected: [
    {
      type: 'prompt',
      location: '/scxml/state[@id="router"]/datamodel/data[@id="router_prompt"]',
      old_value: 'You are a router agent...',
      new_value: 'You are a router agent. Pay special attention to questions...',
      risk_level: 'low'
    }
  ]
}

// Proposal proceeds to testing
```

**Benefits of Modification Limits:**

1. **Safety:** Prevents catastrophic changes that break the system
2. **Stability:** Core functionality remains intact
3. **Predictability:** Changes are incremental and testable
4. **Debuggability:** Limited scope makes issues easier to trace
5. **Rollback-Friendly:** Small changes are easier to revert
6. **Trust:** Users can trust the bot won't go rogue

**Version Metadata:**
```json
{
  "version": "1.2.0",
  "created_at": "2025-10-01T14:30:00Z",
  "created_by": "ai-self-improvement",
  "parent_version": "1.1.0",
  "changes": [
    "Improved router decision logic",
    "Added open questions tracking",
    "Adjusted response threshold calculation"
  ],
  "metrics_before": {
    "response_accuracy": 0.85,
    "user_satisfaction": 0.78,
    "avg_response_time": 2.3
  },
  "metrics_after": {
    "response_accuracy": 0.89,
    "user_satisfaction": 0.82,
    "avg_response_time": 2.1
  },
  "status": "deployed",
  "deployed_at": "2025-10-01T15:00:00Z"
}
```

**✅ Performance Evaluation & Approval Threshold:**

**Performance Metrics (Composite Score):**

**Priority 1 - Must Track (60% weight):**
1. **Engagement Rate** (15%): Do users respond to the bot?
   - `replies_to_bot / total_bot_messages`
2. **Positive/Negative Reaction Ratio** (15%): More 👍 than 👎?
   - `(positive_reactions - negative_reactions) / total_bot_messages`
3. **Error Rate** (10%): Is the bot breaking?
   - `errors / total_jobs`
4. **Router Accuracy** (10%): Is the bot responding at the right times?
   - Measured by engagement after response vs. silence
5. **Token Efficiency** (10%): Cost per response
   - `tokens_used / messages_processed`

**Priority 2 - Should Track (30% weight):**
6. **Conversation Continuation** (10%): Does conversation continue after bot speaks?
   - `conversations_continued / bot_responses`
7. **Correction Rate** (10%): How often do users correct the bot?
   - `user_corrections / total_bot_messages`
8. **Response Time** (10%): How fast is the bot?
   - `avg_response_time_seconds`

**Priority 3 - Nice to Have (10% weight):**
9. **LLM Evaluation Scores** (5%): AI-judged quality
10. **Tool Success Rate** (5%): Do tool calls work?

**Performance Score Calculation:**
```typescript
interface PerformanceMetrics {
  // Priority 1 (60% weight)
  engagement_rate: number;              // 0-1
  positive_negative_ratio: number;      // -1 to 1
  error_rate: number;                   // 0-1
  router_accuracy: number;              // 0-1
  tokens_per_message: number;           // lower is better

  // Priority 2 (30% weight)
  conversation_continuation: number;    // 0-1
  correction_rate: number;              // 0-1
  avg_response_time: number;            // seconds

  // Priority 3 (10% weight)
  llm_evaluation_score: number;         // 0-1
  tool_success_rate: number;            // 0-1
}

function calculatePerformanceScore(metrics: PerformanceMetrics): number {
  // Priority 1 metrics (60%)
  const priority1 = (
    metrics.engagement_rate * 15 +
    ((metrics.positive_negative_ratio + 1) / 2) * 15 + // Normalize -1,1 to 0,1
    (1 - metrics.error_rate) * 10 +
    metrics.router_accuracy * 10 +
    (1 - Math.min(metrics.tokens_per_message / 1000, 1)) * 10 // Normalize tokens
  );

  // Priority 2 metrics (30%)
  const priority2 = (
    metrics.conversation_continuation * 10 +
    (1 - metrics.correction_rate) * 10 +
    (1 - Math.min(metrics.avg_response_time / 10, 1)) * 10 // Normalize time
  );

  // Priority 3 metrics (10%)
  const priority3 = (
    metrics.llm_evaluation_score * 5 +
    metrics.tool_success_rate * 5
  );

  // Total score (0-100)
  return priority1 + priority2 + priority3;
}
```

**✅ Approval Policy (MVP):**

**Initial Approach: Human Approval Required**
- **All changes require human approval** (no automatic deployments)
- Track performance score improvements and metric changes
- Observe data over time to build confidence
- Future: Introduce automatic deployments for low-risk changes once patterns are established

**Approval Workflow:**
```typescript
interface ApprovalWorkflow {
  // All changes require human approval
  require_human_approval: true,

  // But still calculate and display recommendations
  show_recommendation: true,

  // Track approval decisions to learn patterns
  track_approval_history: true,

  // Future: Enable auto-approval for specific change types
  auto_approval_enabled: false
}
```

**Recommendation Thresholds (for display only):**
```typescript
// These inform the human, but don't auto-deploy
const recommendationThresholds = {
  strong_approve: {
    min_improvement: 5,        // ≥5% improvement
    max_degradation: 0,        // No degradation in any metric
    label: "✅ Strongly Recommended"
  },
  approve: {
    min_improvement: 2,        // ≥2% improvement
    max_degradation: 0.02,     // ≤2% degradation in any metric
    label: "👍 Recommended"
  },
  neutral: {
    min_improvement: 0,        // Any improvement
    max_degradation: 0.05,     // ≤5% degradation
    label: "🤷 Neutral - Review Carefully"
  },
  reject: {
    min_improvement: -Infinity,
    max_degradation: 0.05,     // >5% degradation
    label: "⚠️ Not Recommended"
  }
};
```

**✅ Self-Improvement Process:**

**✅ Configuration:**

```typescript
interface SelfImprovementConfig {
  // Analysis schedule (cron format)
  schedule: string;  // Default: '0 3 * * *' (3 AM daily)

  // Analysis period (configurable)
  analysis_period_days: number;  // Default: 7 days

  // Minimum sample size before generating proposals
  min_sample_size: number;  // Default: 100 bot responses

  // Test dataset configuration
  test_dataset: {
    max_size: number;  // Default: 1000 conversations
    min_conversation_length: number;  // Default: 3 messages
    require_clear_outcome: boolean;  // Default: true
  };

  // Proposal limits (prevent too many pending proposals)
  max_pending_proposals: number;  // Default: 5

  // Modification limits (see below)
  modification_limits: ModificationLimits;
}
```

**Scheduled Analysis (Daily):**
```typescript
// Run once per day during low-usage hours (configurable)
const config = await getConfig();
schedule.scheduleJob(config.schedule, async () => {
  logger.info('Starting daily self-improvement analysis');

  // Check if we already have too many pending proposals
  const pendingCount = await db.countProposals({ status: 'pending_approval' });
  if (pendingCount >= config.max_pending_proposals) {
    logger.info(`Skipping analysis: ${pendingCount} proposals already pending review`);
    return;
  }

  // 1. Collect metrics from configurable period
  const metrics = await collectMetrics({
    period: `${config.analysis_period_days}d`,
    min_sample_size: config.min_sample_size
  });

  // 2. Analyze logs for patterns
  const patterns = await analyzeLogs({
    period: '7d',
    focus: ['errors', 'corrections', 'missed_opportunities']
  });

  // 3. Generate improvement proposals
  const proposals = await generateProposals(metrics, patterns);

  // 4. For each proposal:
  for (const proposal of proposals) {
    // Validate XML
    const validation = await validateStateChart(proposal.xml);
    if (!validation.valid) {
      logger.warn(`Proposal ${proposal.id} failed validation`, validation.error);
      continue;
    }

    // Run simulation tests
    const testResults = await testStateChart(proposal.xml, {
      test_data: await getAnonymizedTestData(),
      baseline_version: getCurrentVersion()
    });

    // Calculate expected improvement
    const evaluation = await evaluateProposal(proposal, testResults);

    // Store proposal in database for human review
    await storeProposal({
      ...proposal,
      validation,
      test_results: testResults,
      evaluation,
      status: 'pending_approval',
      created_at: new Date()
    });

    logger.info(`Proposal ${proposal.id} ready for review`, {
      expected_improvement: evaluation.improvement_percent,
      recommendation: evaluation.recommendation
    });
  }

  // 5. Dashboard notification only (no email/Discord spam)
  // Admin checks dashboard when convenient
  logger.info(`${proposals.length} proposals ready for review at /dashboard/statechart/proposals`);
});
```

**Anonymized Test Data Generation:**

Similar to context summarization, build test dataset over time:

```typescript
interface TestConversation {
  id: string;
  anonymized: true;
  messages: Array<{
    role: 'user' | 'bot';
    content: string;  // PII removed
    timestamp: number;
    metadata: {
      channel_type: string;  // 'general' | 'support' | 'casual'
      conversation_length: number;
      bot_triggered: boolean;
      user_engaged: boolean;
      user_reaction?: 'positive' | 'negative' | 'neutral';
    };
  }>;
  outcome: {
    successful: boolean;
    engagement_score: number;
    correction_needed: boolean;
  };
}

// Build test dataset incrementally
async function addToTestDataset(conversation: Conversation) {
  // Only add if conversation is complete and has clear outcome
  if (!conversation.is_complete) return;

  // Anonymize conversation
  const anonymized = await anonymizeConversation(conversation);

  // Store in database
  const testConversation = await db.testConversations.insert({
    ...anonymized,
    created_at: new Date(),
    statechart_version: getCurrentVersion(),
    test_results: []  // Will be populated as versions are tested
  });

  // Maintain dataset size (keep most recent 1000 conversations)
  await db.testConversations.deleteOldest(1000);

  return testConversation;
}

async function anonymizeConversation(conversation: Conversation): Promise<TestConversation> {
  return {
    id: generateId(),
    anonymized: true,
    messages: conversation.messages.map(msg => ({
      role: msg.author.bot ? 'bot' : 'user',
      content: await removePII(msg.content),  // Strip names, emails, etc.
      timestamp: msg.timestamp,
      metadata: {
        channel_type: inferChannelType(conversation.channel),
        conversation_length: conversation.messages.length,
        bot_triggered: msg.author.bot,
        user_engaged: hasUserEngagement(msg),
        user_reaction: getUserReaction(msg)
      }
    })),
    outcome: {
      successful: evaluateConversationSuccess(conversation),
      engagement_score: calculateEngagementScore(conversation),
      correction_needed: hasUserCorrections(conversation)
    },
    test_results: []  // Will track which versions were tested with this conversation
  };
}
```

**✅ Test Conversation Tracking:**

Track which versions have been tested with which conversations, including success/failure:

```typescript
interface TestConversation {
  id: string;
  anonymized: true;
  messages: Array<{
    role: 'user' | 'bot';
    content: string;
    timestamp: number;
    metadata: {
      channel_type: string;
      conversation_length: number;
      bot_triggered: boolean;
      user_engaged: boolean;
      user_reaction?: 'positive' | 'negative' | 'neutral';
    };
  }>;
  outcome: {
    successful: boolean;
    engagement_score: number;
    correction_needed: boolean;
  };

  // Track test results across versions
  test_results: Array<{
    version_id: string;
    version_number: string;
    tested_at: Date;
    result: 'pass' | 'fail';
    metrics: {
      engagement_score: number;
      response_time_ms: number;
      error_occurred: boolean;
      correct_decision: boolean;  // Did bot make right respond/observe choice?
    };
    comparison_to_baseline?: {
      engagement_delta: number;
      response_time_delta: number;
      improvement: boolean;
    };
  }>;

  // Metadata
  created_at: Date;
  created_from_version: string;  // Which version was running when this was captured
  last_tested_at?: Date;
  times_tested: number;
  pass_rate: number;  // % of versions that passed this test

  // Test case lifecycle
  status: 'active' | 'outdated' | 'deprecated';
  outdated_reason?: string;
}

// When testing a proposal
async function testProposalWithConversation(
  proposalId: string,
  testConversationId: string,
  baselineVersionId: string
): Promise<TestResult> {

  const proposal = await db.getProposal(proposalId);
  const testConversation = await db.getTestConversation(testConversationId);
  const baselineVersion = await db.getStateChartVersion(baselineVersionId);

  // Run test with baseline version
  const baselineResult = await runSimulation(
    baselineVersion.xml_content,
    testConversation.messages
  );

  // Run test with proposed version
  const proposalResult = await runSimulation(
    proposal.xml_content,
    testConversation.messages
  );

  // Compare results
  const comparison = {
    engagement_delta: proposalResult.engagement_score - baselineResult.engagement_score,
    response_time_delta: proposalResult.response_time_ms - baselineResult.response_time_ms,
    improvement: proposalResult.engagement_score > baselineResult.engagement_score &&
                 !proposalResult.error_occurred
  };

  // Determine pass/fail
  const result: 'pass' | 'fail' =
    !proposalResult.error_occurred &&
    proposalResult.engagement_score >= baselineResult.engagement_score * 0.95  // Allow 5% degradation
      ? 'pass'
      : 'fail';

  // Store test result in test conversation
  await db.testConversations.addTestResult(testConversationId, {
    version_id: proposalId,
    version_number: proposal.version,
    tested_at: new Date(),
    result,
    metrics: {
      engagement_score: proposalResult.engagement_score,
      response_time_ms: proposalResult.response_time_ms,
      error_occurred: proposalResult.error_occurred,
      correct_decision: proposalResult.correct_decision
    },
    comparison_to_baseline: comparison
  });

  // Update test conversation metadata
  await db.testConversations.update(testConversationId, {
    last_tested_at: new Date(),
    times_tested: testConversation.times_tested + 1,
    pass_rate: calculatePassRate(testConversation.test_results)
  });

  return {
    test_conversation_id: testConversationId,
    result,
    baseline_metrics: baselineResult,
    proposal_metrics: proposalResult,
    comparison
  };
}

// Run full test suite
async function runTestSuite(
  proposalId: string,
  testingLevel: 'basic' | 'standard' | 'extensive'
): Promise<TestSuiteResults> {

  const proposal = await db.getProposal(proposalId);
  const baselineVersion = await db.getStateChartVersion(proposal.parent_version_id);

  // Determine how many tests to run based on level
  const testCount = {
    basic: 100,
    standard: 500,
    extensive: 1000
  }[testingLevel];

  // Get active test conversations
  const testConversations = await db.testConversations.find({
    status: 'active',
    limit: testCount,
    sort: { last_tested_at: 'asc' }  // Prioritize least recently tested
  });

  const results: TestResult[] = [];

  for (const testConv of testConversations) {
    const result = await testProposalWithConversation(
      proposalId,
      testConv.id,
      baselineVersion.id
    );
    results.push(result);
  }

  // Calculate aggregate metrics
  const passed = results.filter(r => r.result === 'pass').length;
  const failed = results.filter(r => r.result === 'fail').length;
  const pass_rate = passed / results.length;

  const avg_engagement_delta =
    results.reduce((sum, r) => sum + r.comparison.engagement_delta, 0) / results.length;

  const avg_response_time_delta =
    results.reduce((sum, r) => sum + r.comparison.response_time_delta, 0) / results.length;

  return {
    proposal_id: proposalId,
    testing_level: testingLevel,
    total_tests: results.length,
    passed,
    failed,
    pass_rate,
    avg_engagement_delta,
    avg_response_time_delta,
    overall_improvement: avg_engagement_delta > 0 && pass_rate >= 0.95,
    individual_results: results
  };
}

// Identify outdated test cases
async function identifyOutdatedTests(): Promise<string[]> {
  const config = await getTestMaintenanceConfig();
  const allTests = await db.testConversations.find({ status: 'active' });
  const outdatedTests: string[] = [];

  for (const test of allTests) {
    // Test is outdated if:

    // 1. It hasn't been tested in a long time (configurable, default: 90 days)
    const daysSinceLastTest =
      (Date.now() - test.last_tested_at.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceLastTest > config.max_days_untested) {
      await db.testConversations.update(test.id, {
        status: 'outdated',
        outdated_reason: `Not tested in over ${config.max_days_untested} days`
      });
      outdatedTests.push(test.id);
      continue;
    }

    // 2. Pass rate is consistently 100% (too easy, not useful)
    //    Only mark if tested enough times (configurable, default: 10)
    if (test.pass_rate === 1.0 && test.times_tested >= config.min_tests_for_outdating) {
      await db.testConversations.update(test.id, {
        status: 'outdated',
        outdated_reason: 'Always passes - not discriminating enough'
      });
      outdatedTests.push(test.id);
      continue;
    }

    // 3. Pass rate is consistently 0% (impossible or broken test)
    //    Only mark if tested enough times (configurable, default: 10)
    if (test.pass_rate === 0 && test.times_tested >= config.min_tests_for_outdating) {
      await db.testConversations.update(test.id, {
        status: 'outdated',
        outdated_reason: 'Always fails - may be broken or impossible'
      });
      outdatedTests.push(test.id);
      continue;
    }

    // 4. Test references features that no longer exist
    const currentVersion = await db.getCurrentVersion();
    const referencesRemovedFeatures = await checkForRemovedFeatures(
      test,
      currentVersion.xml_content
    );
    if (referencesRemovedFeatures) {
      await db.testConversations.update(test.id, {
        status: 'outdated',
        outdated_reason: 'References features that no longer exist'
      });
      outdatedTests.push(test.id);
      continue;
    }
  }

  logger.info(`Identified ${outdatedTests.length} outdated test cases`);
  return outdatedTests;
}

// Test maintenance configuration
interface TestMaintenanceConfig {
  // How long before a test is considered stale (default: 90 days)
  max_days_untested: number;

  // Minimum number of tests before marking as outdated (default: 10)
  min_tests_for_outdating: number;

  // How long before deprecated tests are deleted (default: 30 days)
  deprecation_period_days: number;

  // Target dataset size (default: 1000)
  target_dataset_size: number;

  // Whether to mark 100% pass rate as outdated (default: true)
  mark_perfect_pass_rate_outdated: boolean;

  // Whether to mark 0% pass rate as outdated (default: true)
  mark_zero_pass_rate_outdated: boolean;
}

// Default configuration
const DEFAULT_TEST_MAINTENANCE_CONFIG: TestMaintenanceConfig = {
  max_days_untested: 90,
  min_tests_for_outdating: 10,
  deprecation_period_days: 30,
  target_dataset_size: 1000,
  mark_perfect_pass_rate_outdated: true,
  mark_zero_pass_rate_outdated: true
};

// Periodically clean up test dataset
schedule.scheduleJob('0 4 * * 0', async () => {  // Weekly at 4 AM Sunday
  logger.info('Starting test dataset maintenance');

  // Identify and mark outdated tests
  const outdated = await identifyOutdatedTests();

  // Remove deprecated tests (outdated for > 30 days)
  const deprecated = await db.testConversations.find({
    status: 'outdated',
    updated_at: { $lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
  });

  for (const test of deprecated) {
    await db.testConversations.update(test.id, {
      status: 'deprecated'
    });
  }

  logger.info(`Maintenance complete: ${outdated.length} outdated, ${deprecated.length} deprecated`);
});
```

**Test Result Visualization (Dashboard):**

```
┌─────────────────────────────────────────────────────────┐
│ Proposal #042: Improve Question Detection               │
│                                                          │
│ Test Results: 487 / 500 passed (97.4%)                  │
│                                                          │
│ Performance vs Baseline:                                │
│ ✓ Engagement:     +12.3% (0.65 → 0.73)                  │
│ ✓ Response Time:  -5.2%  (2.3s → 2.2s)                  │
│ ✓ Error Rate:     -15.0% (0.08 → 0.068)                 │
│                                                          │
│ Failed Tests (13):                                       │
│ • test_conv_123: Missed indirect question                │
│ • test_conv_456: False positive on statement             │
│ • test_conv_789: Timeout on long context                 │
│ ... (view all)                                           │
│                                                          │
│ Test Coverage:                                           │
│ • Questions: 150 tests (98% pass)                        │
│ • Statements: 200 tests (97% pass)                       │
│ • Edge Cases: 100 tests (95% pass)                       │
│ • Error Handling: 50 tests (100% pass)                   │
│                                                          │
│ [View Failed Tests] [Re-run Tests] [Approve Proposal]   │
└─────────────────────────────────────────────────────────┘
```

**✅ Storage Strategy:**

**Database Storage (Neo4j):**
```typescript
// StateChart versions stored in database
interface StateChartVersion {
  id: string;                    // UUID
  version: string;               // Semantic version (1.0.0, 1.1.0, etc.)
  xml_content: string;           // Full SCXML content
  parent_version_id?: string;    // Link to parent version
  created_at: Date;
  created_by: 'human' | 'ai';
  status: 'draft' | 'testing' | 'approved' | 'deployed' | 'rolled_back';
  deployed_at?: Date;
  rolled_back_at?: Date;

  // Metadata
  changes: string[];             // List of changes made
  risk_level: 'low' | 'moderate' | 'high';

  // Metrics
  metrics_before?: PerformanceMetrics;
  metrics_after?: PerformanceMetrics;
  performance_score_before?: number;
  performance_score_after?: number;
  improvement_percent?: number;

  // Test results tracking
  test_results: Array<{
    test_conversation_id: string;
    tested_at: Date;
    outcome: 'success' | 'failure';
    metrics: {
      engagement_score: number;
      response_time: number;
      error_occurred: boolean;
    };
  }>;
}

// Proposals stored in database
interface StateChartProposal {
  id: string;
  version: string;               // Proposed version number
  xml_content: string;
  parent_version_id: string;
  created_at: Date;
  status: 'pending_approval' | 'approved' | 'rejected';

  // Analysis
  problem_identified: string;
  proposed_solution: string;
  changes: string[];
  risk_level: 'low' | 'moderate' | 'high';

  // Validation & Testing
  validation_result: ValidationResult;
  test_results: Array<{
    test_conversation_id: string;
    baseline_version_id: string;
    tested_at: Date;
    outcome: 'success' | 'failure';
    metrics: {
      engagement_score: number;
      response_time: number;
      error_occurred: boolean;
    };
    comparison_to_baseline: {
      engagement_delta: number;
      response_time_delta: number;
      improvement: boolean;
    };
  }>;
  evaluation: EvaluationResult;

  // Approval
  reviewed_by?: string;
  reviewed_at?: Date;
  approval_notes?: string;

  // If rejected, track reason
  rejection_reason?: string;
}

// Current version pointer
interface CurrentVersion {
  server_id: string;
  statechart_version_id: string;
  deployed_at: Date;
}
```

**File System (Bootstrap Only):**

```
statecharts/
  base-agent.xml              # Initial version (used until DB is ready)
```

**Database Schema (Neo4j):**

```cypher
// Version node
CREATE (v:StateChartVersion {
  id: 'uuid',
  version: '1.0.0',
  xml_content: '<scxml>...</scxml>',
  created_at: datetime(),
  created_by: 'human',
  status: 'deployed'
})

// Version relationships
(v1:StateChartVersion)-[:PARENT_OF]->(v2:StateChartVersion)
(v:StateChartVersion)-[:DEPLOYED_TO]->(s:Server)
(v:StateChartVersion)-[:TESTED_WITH]->(tc:TestConversation)

// Proposal node
CREATE (p:StateChartProposal {
  id: 'uuid',
  version: '1.1.0',
  xml_content: '<scxml>...</scxml>',
  status: 'pending_approval',
  problem_identified: 'Router missing questions',
  proposed_solution: 'Improve router prompt',
  created_at: datetime()
})

// Proposal relationships
(p:StateChartProposal)-[:PROPOSES_CHANGE_TO]->(v:StateChartVersion)
(p:StateChartProposal)-[:BECOMES]->(v2:StateChartVersion)  // If approved
(p:StateChartProposal)-[:TESTED_WITH]->(tc:TestConversation)

// Multiple proposals can exist for same parent version
(v:StateChartVersion)<-[:PROPOSES_CHANGE_TO]-(p1:StateChartProposal)
(v:StateChartVersion)<-[:PROPOSES_CHANGE_TO]-(p2:StateChartProposal)
(v:StateChartVersion)<-[:PROPOSES_CHANGE_TO]-(p3:StateChartProposal)

// Track proposal sequence over time
(p1:StateChartProposal)-[:NEXT_PROPOSAL]->(p2:StateChartProposal)
```

**Proposal Versioning Strategy:**

Instead of limiting to one proposal at a time, allow multiple proposals to accumulate:

```typescript
// Generate proposal
async function generateProposal(
  parentVersionId: string,
  problem: string,
  solution: string
): Promise<StateChartProposal> {

  // Get parent version
  const parentVersion = await db.getStateChartVersion(parentVersionId);

  // Get previous proposals for this parent (to avoid duplicates)
  const existingProposals = await db.getProposals({
    parent_version_id: parentVersionId,
    status: ['pending_approval', 'approved']
  });

  // Check if similar proposal already exists
  const isDuplicate = existingProposals.some(p =>
    p.problem_identified === problem
  );

  if (isDuplicate) {
    logger.info('Similar proposal already exists, skipping');
    return null;
  }

  // Generate new proposal
  const proposal = {
    id: generateId(),
    version: calculateNextVersion(parentVersion.version),
    xml_content: await generateModifiedXML(parentVersion.xml_content, solution),
    parent_version_id: parentVersionId,
    created_at: new Date(),
    status: 'pending_approval',
    problem_identified: problem,
    proposed_solution: solution,
    // ... rest of fields
  };

  // Store in database
  await db.createProposal(proposal);

  // Link to previous proposal (if any)
  const latestProposal = await db.getLatestProposal(parentVersionId);
  if (latestProposal) {
    await db.createRelationship(latestProposal.id, 'NEXT_PROPOSAL', proposal.id);
  }

  return proposal;
}

// When admin approves a proposal
async function approveProposal(proposalId: string, adminId: string) {
  const proposal = await db.getProposal(proposalId);

  // Create new version from proposal
  const newVersion = {
    id: generateId(),
    version: proposal.version,
    xml_content: proposal.xml_content,
    parent_version_id: proposal.parent_version_id,
    created_at: new Date(),
    created_by: 'ai',
    status: 'approved',
    changes: proposal.changes,
    risk_level: proposal.risk_level,
    test_results: proposal.test_results
  };

  await db.createStateChartVersion(newVersion);

  // Link proposal to new version
  await db.createRelationship(proposal.id, 'BECOMES', newVersion.id);

  // Update proposal status
  await db.updateProposal(proposalId, {
    status: 'approved',
    reviewed_by: adminId,
    reviewed_at: new Date()
  });

  // Other pending proposals for same parent are now outdated
  // (but keep them for historical reference)
  await db.updateProposals({
    parent_version_id: proposal.parent_version_id,
    status: 'pending_approval',
    id_not: proposalId
  }, {
    status: 'outdated',
    outdated_reason: `Superseded by approved proposal ${proposalId}`
  });

  logger.info(`Proposal ${proposalId} approved, created version ${newVersion.version}`);

  return newVersion;
}
```

**Loading StateChart:**

```typescript
async function loadStateChart(serverId: string): Promise<string> {
  // Try to load from database first
  const currentVersion = await db.getCurrentVersion(serverId);

  if (currentVersion) {
    const version = await db.getStateChartVersion(currentVersion.statechart_version_id);
    return version.xml_content;
  }

  // Fallback to file system (bootstrap)
  return fs.readFileSync('statecharts/base-agent.xml', 'utf-8');
}

// When deploying new version
async function deployStateChartVersion(versionId: string, serverId: string) {
  const version = await db.getStateChartVersion(versionId);

  // Update current version pointer
  await db.setCurrentVersion(serverId, versionId);

  // Update version status
  await db.updateStateChartVersion(versionId, {
    status: 'deployed',
    deployed_at: new Date()
  });

  // Reload workers with new version
  await workerPool.reloadStateChart(serverId);

  logger.info(`Deployed StateChart version ${version.version} to server ${serverId}`);
}
```

**Self-Improvement Triggers:**

**Scheduled (Primary):**
- **Daily analysis** at 3 AM (low usage time)
- Analyzes past 7 days of data
- Generates proposals for human review

**Metric-Based (Secondary):**
- Critical degradation detected (error rate spike)
- Cost threshold exceeded
- User satisfaction drops significantly
- Triggers immediate analysis and proposal

**Pattern-Based (Tertiary):**
- Repeated similar errors over time
- Consistent user corrections on specific topics
- Tool calls failing repeatedly

**Example Self-Improvement Scenarios:**

**Scenario 1: Improve Router Accuracy**
```
Problem: Router Model frequently misidentifies questions
Metrics: response_trigger_distribution shows low question detection

Analysis: LLM reviews logs, finds pattern of missed questions
Proposal: Modify router prompt to better detect questions
Change: Update system prompt in StateChart XML

Testing: Run against historical conversations
Result: Question detection improves from 75% to 88%
Deploy: New StateChart version 1.3.0
```

**Scenario 2: Optimize Context Window**
```
Problem: Hitting token limits frequently
Metrics: context_window_exceeded_total increasing

Analysis: LLM finds that topic summaries are too verbose
Proposal: Reduce max_summary_tokens from 500 to 300
Change: Update configuration in StateChart datamodel

Testing: Simulate with recent conversations
Result: Token usage reduced by 20%, no quality loss
Deploy: New StateChart version 1.3.1
```

**Scenario 3: Add New State for Better Flow**
```
Problem: Bot sometimes responds before gathering enough context
Metrics: premature_response_count increasing

Analysis: LLM identifies need for "context validation" state
Proposal: Add new state between "context building" and "call LLM"
Change: Insert new state in StateChart XML

Testing: Extensive simulation required (structural change)
Result: Premature responses reduced by 60%
Deploy: New StateChart version 2.0.0 (major version)
```

**Safety Mechanisms:**

**1. Validation:**
```typescript
function validateStateChart(xml: string): ValidationResult {
  // Parse XML
  const parsed = parseXML(xml);

  // Check structure
  if (!hasRequiredStates(parsed)) {
    return { valid: false, error: "Missing required states" };
  }

  // Check for infinite loops
  if (hasInfiniteLoops(parsed)) {
    return { valid: false, error: "Potential infinite loop detected" };
  }

  // Check for security issues
  if (modifiesLockedSections(parsed)) {
    return { valid: false, error: "Attempted to modify locked section" };
  }

  return { valid: true };
}
```

**2. Simulation Testing:**
```typescript
async function testStateChart(xml: string): Promise<TestResults> {
  // Create test worker with new StateChart
  const testWorker = createTestWorker(xml);

  // Run against historical conversations
  const results = await runTestConversations(testWorker, historicalData);

  // Compare metrics to baseline
  return {
    success_rate: results.success_rate,
    avg_response_time: results.avg_response_time,
    error_count: results.error_count,
    improvement: compareToBaseline(results)
  };
}
```

**3. Automatic Rollback:**
```typescript
// Monitor deployed version
async function monitorDeployment(version: string) {
  const baseline = await getBaselineMetrics();

  setInterval(async () => {
    const current = await getCurrentMetrics();

    // Check for degradation
    if (current.error_rate > baseline.error_rate * 1.5) {
      logger.error(`Version ${version} showing elevated errors, rolling back`);
      await rollback(version);
    }

    if (current.response_time > baseline.response_time * 1.3) {
      logger.error(`Version ${version} showing slow responses, rolling back`);
      await rollback(version);
    }
  }, 60000); // Check every minute
}
```

**Human Approval Workflow:**

**For Low-Risk Changes:**
- Automatic deployment after validation + testing
- Human notified of change
- Can manually rollback if needed

**For Moderate-Risk Changes:**
- Automatic proposal generation
- Human reviews diff and test results
- Human approves or rejects
- Automatic deployment after approval

**For High-Risk Changes:**
- Blocked from automatic modification
- Human must manually create and test
- Requires explicit approval

**Web Dashboard Integration:**

**StateChart Evolution Page:**
- Current version info
- Pending proposals (awaiting approval)
- Version history with metrics
- Diff viewer (compare versions)
- Rollback controls
- Approval/rejection interface

**Proposal Review Interface:**
```
┌─────────────────────────────────────────┐
│ Proposal #042: Improve Question Detection│
│                                          │
│ Created: 2025-10-01 by AI               │
│ Risk Level: Moderate                     │
│                                          │
│ Problem:                                 │
│ Router missing 25% of questions          │
│                                          │
│ Proposed Changes:                        │
│ [View Diff] [View Full XML]             │
│                                          │
│ Test Results:                            │
│ ✓ XML validation passed                 │
│ ✓ Simulation: 88% question detection    │
│ ✓ No performance degradation             │
│                                          │
│ Expected Impact:                         │
│ + Question detection: 75% → 88%          │
│ + User satisfaction: +5%                 │
│ - Token usage: +2%                       │
│                                          │
│ [Approve] [Reject] [Request Changes]    │
└─────────────────────────────────────────┘
```

**Benefits of Self-Modification:**

1. **Continuous Improvement:** Bot gets better over time without manual intervention
2. **Adaptive:** Responds to changing usage patterns and user needs
3. **Data-Driven:** Changes based on actual metrics, not assumptions
4. **Rapid Iteration:** Can test and deploy improvements quickly
5. **Learning from Mistakes:** Analyzes errors and fixes them automatically
6. **Cost Optimization:** Can optimize for efficiency and reduce costs
7. **Personalization:** Can adapt to specific server/community needs

**Challenges & Considerations:**

1. **Safety:** Must prevent harmful modifications
2. **Stability:** Balance improvement with reliability
3. **Transparency:** Users should know when bot behavior changes
4. **Accountability:** Track why changes were made
5. **Complexity:** Self-modifying systems can be hard to debug
6. **Trust:** Users need to trust the self-improvement process

**Advanced Features (Future Considerations):**

**Automated Locking System:**

Once the system matures and we have confidence in automatic deployments, we may want to implement locked sections to prevent modification of critical components.

**Challenge:** The StateChart library doesn't currently support custom attributes like `locked="true"`.

**Potential Approaches:**
1. **Propose library enhancement:** Add `locked` attribute support to @tkottke90/statecharts
2. **External lock configuration:** Store lock rules in database/config, validate against them
3. **Convention-based:** Use XML comments or naming conventions to indicate locked sections

**Lock Categories (Conceptual):**
- **Security & Privacy:** Data retention policies, consent requirements, sensitive data detection
- **Core States:** Prevent removal of essential states (initial, router, callLLM, final)
- **Critical Integrations:** LLM invocations, external service calls
- **Error Handling:** Core error recovery logic

**Decision:** Deferred until automatic deployments are implemented. Human approval provides sufficient safety for MVP.

**Other Future Enhancements:**

- **A/B Testing:** Run multiple StateChart versions simultaneously, compare results
- **Genetic Algorithms:** Evolve StateCharts through mutation and selection
- **Multi-Agent Collaboration:** Multiple AI agents propose and review changes
- **User Feedback Integration:** Incorporate explicit user feedback into improvements
- **Cross-Server Learning:** Share successful modifications across servers
- **Automatic Approval:** For low-risk patches with strong test results, enable auto-deployment

---

### 7. Multi-Source Input (HTTP + Discord)
The worker should handle requests from both HTTP endpoints and Discord events.

**Questions to Address:**
- Should HTTP and Discord inputs:
  - Share the same job queue and processing pipeline?
  - Have different priority levels?
  - Support different response mechanisms?
  - Have different statechart flows?
- What HTTP endpoints do we need?
  - `/chat` - Direct chat interface
  - `/webhook` - External service integrations
  - `/admin` - Management and control
- How do we authenticate HTTP requests?
- Should HTTP responses be synchronous or async (webhook-based)?

**Notes:**
- Current `MessageCreate` handler already adds jobs to the pool
- Need to implement HTTP controllers that do the same
- **Lower priority** - Will benefit from implementation of other capabilities first

---

## Glossary

**AI Router Agent:** A small, efficient LLM used to make quick decisions about whether the bot should respond to a message or observe silently.

**Anonymization:** The process of removing personally identifiable information (PII) from data before storage or analysis.

**Cost-Based Modification:** A system where changes to the StateChart accumulate "cost" based on complexity and risk, determining the version bump type (patch/minor/major/experimental).

**Context Window:** The amount of text (measured in tokens) that an LLM can process at once, including both input and output.

**Engagement Rate:** Metric measuring how often users respond to or interact with the bot's messages.

**Graph RAG:** Retrieval-Augmented Generation using a graph database (Neo4j) to store and retrieve knowledge with relationships.

**JSON Lines:** A text format where each line is a valid JSON object, useful for streaming logs and easy parsing.

**LLM (Large Language Model):** AI models like GPT-4, Claude, or Llama that can understand and generate human-like text.

**Neo4j:** A graph database used for storing relationships between entities (facts, users, conversations).

**OAuth2:** An authorization framework used to secure access to the web dashboard and API endpoints.

**Participation Frequency Weighting:** A mechanism that makes the bot more selective about responding as it participates more frequently in a conversation.

**Personality Traits:** Configurable parameters (0-100 scale) that influence the bot's behavior: Helpfulness, Sarcasm, Formality, Verbosity, Confidence, Curiosity.

**PII (Personally Identifiable Information):** Data that can identify an individual, such as names, email addresses, phone numbers, etc.

**Prometheus:** An open-source monitoring system that collects and stores metrics as time series data.

**RAG (Retrieval-Augmented Generation):** A technique where an LLM retrieves relevant information from a database before generating a response.

**Redis:** An in-memory data store used for caching, session management, and short-term data storage.

**Rolling Topic Summary:** A continuously updated summary of conversation history that compresses older messages to manage context window limits.

**Router Model:** See "AI Router Agent."

**StateChart:** A state machine defined in XML that orchestrates the bot's message processing workflow.

**Test Conversation:** An anonymized conversation used to test proposed StateChart modifications before deployment.

**Token:** The basic unit of text that LLMs process (roughly 4 characters or 0.75 words in English).

**Tool/Function Calling:** The ability for an LLM to invoke external functions or APIs (e.g., web search, link ingestion) to gather information.

**VectorDB:** A database optimized for storing and searching vector embeddings, used for semantic similarity search.

**Worker Thread:** A separate thread of execution in NodeJS that handles LLM processing without blocking the main thread.

---

## Appendix A: Configuration Parameters

This section consolidates all configurable parameters mentioned throughout the design document. Default values are provided as starting points and should be tuned based on actual usage data.

### Self-Improvement Configuration

```typescript
interface SelfImprovementConfig {
  // Analysis schedule (cron format)
  schedule: string;                    // Default: '0 3 * * *' (3 AM daily)

  // Analysis period
  analysis_period_days: number;        // Default: 7 days

  // Minimum sample size before generating proposals
  min_sample_size: number;             // Default: 100 bot responses

  // Test dataset configuration
  test_dataset: {
    max_size: number;                  // Default: 1000 conversations
    min_conversation_length: number;   // Default: 3 messages
    require_clear_outcome: boolean;    // Default: true
  };

  // Proposal limits
  max_pending_proposals: number;       // Default: 5
}
```

**Defaults:**
- `schedule`: `'0 3 * * *'` (3 AM daily)
- `analysis_period_days`: `7`
- `min_sample_size`: `100`
- `test_dataset.max_size`: `1000`
- `test_dataset.min_conversation_length`: `3`
- `test_dataset.require_clear_outcome`: `true`
- `max_pending_proposals`: `5`

### Test Maintenance Configuration

```typescript
interface TestMaintenanceConfig {
  // How long before a test is considered stale
  max_days_untested: number;           // Default: 90 days

  // Minimum number of tests before marking as outdated
  min_tests_for_outdating: number;     // Default: 10

  // How long before deprecated tests are deleted
  deprecation_period_days: number;     // Default: 30 days

  // Target dataset size
  target_dataset_size: number;         // Default: 1000

  // Whether to mark 100% pass rate as outdated
  mark_perfect_pass_rate_outdated: boolean;  // Default: true

  // Whether to mark 0% pass rate as outdated
  mark_zero_pass_rate_outdated: boolean;     // Default: true
}
```

**Defaults:**
- `max_days_untested`: `90`
- `min_tests_for_outdating`: `10`
- `deprecation_period_days`: `30`
- `target_dataset_size`: `1000`
- `mark_perfect_pass_rate_outdated`: `true`
- `mark_zero_pass_rate_outdated`: `true`

### Change Cost Configuration

```typescript
interface ChangeCosts {
  states: {
    add_root_state: number;            // Default: 1.0
    add_nested_state: number;          // Default: 0.5
    remove_state: number;              // Default: 3.0
    rename_state: number;              // Default: 0.3
    modify_state_logic: number;        // Default: 0.7
  };

  transitions: {
    add_transition: number;            // Default: 0.4
    remove_transition: number;         // Default: 1.5
    modify_condition: number;          // Default: 0.6
    change_target: number;             // Default: 0.8
  };

  prompts: {
    minor_edit: number;                // Default: 0.1 (< 100 chars)
    moderate_edit: number;             // Default: 0.3 (100-500 chars)
    major_rewrite: number;             // Default: 2.0 (> 500 chars)
  };

  configuration: {
    adjust_threshold: number;          // Default: 0.2
    adjust_limit: number;              // Default: 0.2
    change_behavior: number;           // Default: 0.5
  };

  datamodel: {
    add_variable: number;              // Default: 0.3
    remove_variable: number;           // Default: 1.0
    modify_initial_value: number;      // Default: 0.2
  };

  invocations: {
    add_invoke: number;                // Default: 1.5
    remove_invoke: number;             // Default: 3.0
    modify_invoke_params: number;      // Default: 0.8
  };

  error_handling: {
    add_error_handler: number;         // Default: 0.8
    remove_error_handler: number;      // Default: 2.5
    modify_error_handler: number;      // Default: 1.0
  };
}
```

### Version Type Thresholds

```typescript
interface VersionThresholds {
  patch: { min: number; max: number };      // Default: { min: 0.1, max: 3.0 }
  minor: { min: number; max: number };      // Default: { min: 3.0, max: 8.0 }
  major: { min: number; max: number };      // Default: { min: 8.0, max: 15.0 }
  experimental: { min: number; max: number }; // Default: { min: 15.0, max: Infinity }
}
```

**Defaults:**
- `patch`: `{ min: 0.1, max: 3.0 }`
- `minor`: `{ min: 3.0, max: 8.0 }`
- `major`: `{ min: 8.0, max: 15.0 }`
- `experimental`: `{ min: 15.0, max: Infinity }`

### Cost Caps

```typescript
interface CostCaps {
  error_handling: number;              // Default: 5.0 (max per proposal)
  invocations: number;                 // Default: 5.0 (max per proposal)
  total_removals: number;              // Default: 5.0 (max per proposal)
  total_proposal: number;              // Default: 20.0 (prevents experimental+)
}
```

**Defaults:**
- `error_handling`: `5.0`
- `invocations`: `5.0`
- `total_removals`: `5.0`
- `total_proposal`: `20.0`

### Approval Requirements by Version Type

```typescript
interface ApprovalRequirements {
  patch: {
    human_approval: boolean;           // Default: true (MVP)
    testing_required: string;          // Default: 'basic' (100 tests)
    rollout_strategy: string;          // Default: 'immediate'
    monitoring_period: string;         // Default: '24h'
    auto_rollback_threshold: number;   // Default: 0.1 (10% degradation)
  };

  minor: {
    human_approval: boolean;           // Default: true
    testing_required: string;          // Default: 'standard' (500 tests)
    rollout_strategy: string;          // Default: 'gradual' (10%→50%→100%)
    monitoring_period: string;         // Default: '72h'
    auto_rollback_threshold: number;   // Default: 0.05 (5% degradation)
  };

  major: {
    human_approval: boolean;           // Default: true
    testing_required: string;          // Default: 'extensive' (1000 tests)
    rollout_strategy: string;          // Default: 'gradual' (5%→25%→50%→100%)
    monitoring_period: string;         // Default: '7d'
    auto_rollback_threshold: number;   // Default: 0.02 (2% degradation)
    require_explicit_confirmation: boolean; // Default: true
  };

  experimental: {
    human_approval: boolean;           // Default: true
    testing_required: string;          // Default: 'extensive' (1000 tests)
    rollout_strategy: string;          // Default: 'opt-in'
    monitoring_period: string;         // Default: '14d'
    auto_rollback_threshold: number;   // Default: 0.01 (1% degradation)
    require_explicit_confirmation: boolean; // Default: true
    warning: string;                   // Default: 'This is an experimental change with high risk'
  };
}
```

### Personality Configuration

```typescript
interface PersonalityConfig {
  // Default personality values (0-100 scale)
  default: {
    helpfulness: number;               // Default: 75
    sarcasm: number;                   // Default: 30
    formality: number;                 // Default: 40
    verbosity: number;                 // Default: 60
    confidence: number;                // Default: 70
    curiosity: number;                 // Default: 50
  };

  // Personality scope
  scope: 'server' | 'channel' | 'user'; // Default: 'server'
}
```

**Default Personality:**
- `helpfulness`: `75`
- `sarcasm`: `30`
- `formality`: `40`
- `verbosity`: `60`
- `confidence`: `70`
- `curiosity`: `50`

### Response Behavior Configuration

```typescript
interface ResponseBehaviorConfig {
  // Base threshold for responding (0-1)
  base_threshold: number;              // Default: 0.7 (70% confidence)

  // Participation frequency weighting
  participation_weight: number;        // Default: 0.3

  // Window for calculating participation ratio
  participation_window_messages: number; // Default: 10

  // Router model configuration
  router_model: {
    provider: string;                  // Default: 'ollama' or 'digitalocean'
    model: string;                     // Default: 'llama3.2:1b' (small, fast)
    temperature: number;               // Default: 0.3 (more deterministic)
    max_tokens: number;                // Default: 100
  };
}
```

**Defaults:**
- `base_threshold`: `0.7`
- `participation_weight`: `0.3`
- `participation_window_messages`: `10`
- `router_model.provider`: `'ollama'` or `'digitalocean'`
- `router_model.model`: `'llama3.2:1b'`
- `router_model.temperature`: `0.3`
- `router_model.max_tokens`: `100`

### Context & Memory Configuration

```typescript
interface ContextConfig {
  // Context window limits
  max_context_tokens: number;          // Default: 2000
  max_summary_tokens: number;          // Default: 500

  // Message history
  max_messages_per_channel: number;    // Default: 100

  // Rolling summary
  summary_trigger_threshold: number;   // Default: 0.8 (80% of max tokens)

  // Storage
  redis: {
    message_ttl_seconds: number;       // Default: 31536000 (1 year)
    summary_ttl_seconds: number;       // Default: 15552000 (6 months)
  };
}
```

**Defaults:**
- `max_context_tokens`: `2000`
- `max_summary_tokens`: `500`
- `max_messages_per_channel`: `100`
- `summary_trigger_threshold`: `0.8`
- `redis.message_ttl_seconds`: `31536000` (1 year)
- `redis.summary_ttl_seconds`: `15552000` (6 months)

### Data Retention Configuration

```typescript
interface DataRetentionConfig {
  // Retention periods (in days)
  messages: number;                    // Default: 365 (1 year)
  summaries: number;                   // Default: 180 (6 months)
  facts: number;                       // Default: -1 (indefinite)

  // Sensitive data detection
  detect_sensitive_data: boolean;      // Default: true
  redact_sensitive_data: boolean;      // Default: true
  warn_on_sensitive_data: boolean;     // Default: true
}
```

**Defaults:**
- `messages`: `365` days
- `summaries`: `180` days
- `facts`: `-1` (indefinite)
- `detect_sensitive_data`: `true`
- `redact_sensitive_data`: `true`
- `warn_on_sensitive_data`: `true`

### Performance Metrics Weights

```typescript
interface MetricsWeights {
  // Priority 1 (60% total weight)
  engagement_rate: number;             // Default: 15%
  positive_negative_ratio: number;     // Default: 15%
  error_rate: number;                  // Default: 10%
  router_accuracy: number;             // Default: 10%
  tokens_per_message: number;          // Default: 10%

  // Priority 2 (30% total weight)
  conversation_continuation: number;   // Default: 10%
  correction_rate: number;             // Default: 10%
  avg_response_time: number;           // Default: 10%

  // Priority 3 (10% total weight)
  llm_evaluation_score: number;        // Default: 5%
  tool_success_rate: number;           // Default: 5%
}
```

### Recommendation Thresholds

```typescript
interface RecommendationThresholds {
  strong_approve: {
    min_improvement: number;           // Default: 5 (≥5% improvement)
    max_degradation: number;           // Default: 0 (no degradation)
  };

  approve: {
    min_improvement: number;           // Default: 2 (≥2% improvement)
    max_degradation: number;           // Default: 0.02 (≤2% degradation)
  };

  neutral: {
    min_improvement: number;           // Default: 0 (any improvement)
    max_degradation: number;           // Default: 0.05 (≤5% degradation)
  };

  reject: {
    min_improvement: number;           // Default: -Infinity
    max_degradation: number;           // Default: 0.05 (>5% degradation)
  };
}
```

**Defaults:**
- `strong_approve`: `{ min_improvement: 5, max_degradation: 0 }`
- `approve`: `{ min_improvement: 2, max_degradation: 0.02 }`
- `neutral`: `{ min_improvement: 0, max_degradation: 0.05 }`
- `reject`: `{ min_improvement: -Infinity, max_degradation: 0.05 }`

---

## Notes & Ideas

*Use this section for brainstorming and capturing ideas during discussions*