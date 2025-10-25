# Phase 1.1 Technical Specification

## 1. Statechart XML Structure

### 1.1 Root Element
```xml
<?xml version="1.0" encoding="UTF-8"?>
<scxml 
  xmlns="http://www.w3.org/2005/07/scxml"
  version="1.0"
  datamodel="ecmascript"
  name="discord-agent-mvp"
  initial="intake"
>
```

### 1.2 Global Datamodel
All data shared across states, initialized empty and populated by handlers.

### 1.3 State Structure
Each state has:
- `<onentry>` - Executed when entering state (logging)
- `<onexit>` - Executed when exiting state (cleanup)
- `<transition>` - Defines next state based on events

---

## 2. Worker Implementation Details

### 2.1 Statechart Initialization

```typescript
// In Worker constructor
this.statechart = StateChart.fromXML(config.statechart);

// In processJob method
const job = await this.loadJob(jobId);
this.statechart.start(); // Start execution
this.setupStateListeners();
this.initializeDatamodel(job);
```

### 2.2 State Listeners

```typescript
private setupStateListeners() {
  this.statechart.onStateChange((state) => {
    this.logger.debug(`State changed to: ${state.name}`);
    this.handleStateChange(state);
  });
}

private async handleStateChange(state: any) {
  switch(state.name) {
    case 'intake':
      await this.handleIntake();
      break;
    case 'router':
      await this.handleRouter();
      break;
    // ... etc
  }
}
```

### 2.3 Datamodel Access

```typescript
// Read from datamodel
const shouldRespond = this.statechart.data.shouldRespond;
const messageContent = this.statechart.data.messageContent;

// Write to datamodel
this.statechart.data.shouldRespond = true;
this.statechart.data.llmResponse = response;
```

### 2.4 Event Sending

```typescript
// Trigger transition
this.statechart.send({ type: 'should_respond' });
this.statechart.send({ type: 'should_observe' });
this.statechart.send({ type: 'llm_response_received' });
```

---

## 3. Handler Functions

### 3.1 handleIntake()
**Purpose**: Load job data into statechart

```typescript
async handleIntake(): Promise<void> {
  const job = await this.loadJob(this.currentJobId);
  
  this.statechart.data.jobId = job.jobId;
  this.statechart.data.channelId = job.data.payload.channelId;
  this.statechart.data.userId = job.data.payload.userId;
  this.statechart.data.messageId = job.data.payload.messageId;
  this.statechart.data.messageContent = job.data.payload.messages[job.data.payload.messages.length - 1].content;
  
  this.statechart.send({ type: 'job_loaded' });
}
```

### 3.2 handleRouter()
**Purpose**: Decide if bot should respond

```typescript
async handleRouter(): Promise<void> {
  const { messageContent, botMentioned } = this.statechart.data;
  
  const shouldRespond = 
    botMentioned ||
    messageContent.includes('?') ||
    messageContent.includes('!');
  
  this.statechart.data.shouldRespond = shouldRespond;
  
  if (shouldRespond) {
    this.statechart.send({ type: 'should_respond' });
  } else {
    this.statechart.send({ type: 'should_observe' });
  }
}
```

### 3.3 handleBuildContext()
**Purpose**: Assemble LLM context

```typescript
async handleBuildContext(): Promise<void> {
  const history = await this.fetchMessageHistory(
    this.statechart.data.channelId,
    20
  );
  
  this.statechart.data.messageHistory = history;
  this.statechart.data.systemPrompt = this.getSystemPrompt();
  this.statechart.data.contextAssembled = true;
  
  this.statechart.send({ type: 'context_ready' });
}
```

### 3.4 handleCallLLM()
**Purpose**: Invoke LLM client

```typescript
async handleCallLLM(): Promise<void> {
  try {
    const llmClient = this.llmClients.get('default');
    const response = await llmClient.chat({
      messages: this.statechart.data.messageHistory,
      temperature: 0.7,
      max_tokens: 500,
    });
    
    this.statechart.data.llmResponse = response;
    this.statechart.send({ type: 'llm_response_received' });
  } catch (error) {
    this.statechart.data.llmError = error.message;
    this.statechart.send({ type: 'llm_error' });
  }
}
```

### 3.5 handleRespond()
**Purpose**: Send Discord message

```typescript
async handleRespond(): Promise<void> {
  try {
    const response = await this.sendDiscordMessage(
      this.statechart.data.channelId,
      this.statechart.data.llmResponse.content
    );
    
    this.statechart.data.discordResponse = response;
    this.statechart.send({ type: 'message_sent' });
  } catch (error) {
    this.statechart.data.responseError = error.message;
    this.statechart.send({ type: 'send_error' });
  }
}
```

### 3.6 handleObserve()
**Purpose**: Silent observation

```typescript
async handleObserve(): Promise<void> {
  this.logger.debug(
    `Observing message from ${this.statechart.data.userId} in ${this.statechart.data.channelId}`
  );
  
  this.statechart.send({ type: 'observation_logged' });
}
```

### 3.7 handleFinalize()
**Purpose**: Clean up and complete

```typescript
async handleFinalize(): Promise<void> {
  const processingTime = Date.now() - this.statechart.data.startTime;
  
  this.logger.info(
    `Job ${this.statechart.data.jobId} completed in ${processingTime}ms`
  );
  
  // Job completion handled by pool
}
```

---

## 4. Helper Methods

### 4.1 loadJob(jobId: string)
Load job from Redis and parse

### 4.2 fetchMessageHistory(channelId: string, limit: number)
Fetch last N messages from Redis

### 4.3 getSystemPrompt()
Return system prompt for LLM

### 4.4 sendDiscordMessage(channelId: string, content: string)
Send message to Discord channel

---

## 5. Error Handling

### 5.1 Error Scenarios
- Job not found → Log error, mark failed
- LLM error → Store error, skip respond
- Discord error → Log error, mark failed
- Timeout → Abort, mark failed

### 5.2 Error Recovery
All errors transition to finalize state with error logged.

---

## 6. Configuration

### 6.1 System Prompt
Stored in statechart datamodel, can be updated without code changes.

### 6.2 Router Thresholds
Simple rules for MVP:
- @mention → respond
- Contains "?" → respond
- Reply to bot → respond (Phase 1.2)
- Otherwise → observe

---

## 7. Logging

Each state logs:
- Entry: `Entering state: {stateName}`
- Exit: `Exiting state: {stateName}`
- Errors: `Error in {stateName}: {error}`
- Transitions: `Transitioning to {nextState} via {event}`

---

## 8. Performance Considerations

- Statechart execution is synchronous
- LLM calls are async (awaited)
- Message history fetch is async (awaited)
- Discord sends are async (awaited)
- Total time tracked in datamodel

