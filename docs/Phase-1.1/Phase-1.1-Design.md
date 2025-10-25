# Phase 1.1 Design: Complete StateChart Implementation

## Overview
This document details the design for Phase 1.1, Task 1: implementing a working message processing flow using the statechart. The MVP flow is simplified to focus on core functionality without tool calling or knowledge extraction.

---

## 1. StateChart Flow Architecture

### 1.1 State Diagram
```
┌─────────┐
│ intake  │  Load job data into statechart
└────┬────┘
     │
     ▼
┌─────────┐
│ router  │  Decide: should respond or observe?
└────┬────┘
     │
     ├─ should_respond ──┐
     │                   │
     └─ should_observe ──┤
                         │
                    ┌────▼────┐
                    │ observe │  Silent observation
                    └────┬────┘
                         │
                    ┌────▼─────┐
                    │ finalize │  Clean up & complete
                    └──────────┘

     (if should_respond)
                    ┌──────────────┐
                    │ buildContext │  Assemble LLM context
                    └────┬─────────┘
                         │
                         ▼
                    ┌──────────────┐
                    │   callLLM    │  Invoke LLM client
                    └────┬─────────┘
                         │
                         ▼
                    ┌──────────────┐
                    │  respond     │  Send Discord message
                    └────┬─────────┘
                         │
                         ▼
                    ┌──────────────┐
                    │  finalize    │  Clean up & complete
                    └──────────────┘
```

### 1.2 State Descriptions

| State | Purpose | Input | Output | Next State |
|-------|---------|-------|--------|-----------|
| **intake** | Load job data into statechart context | Job from Redis | Populated datamodel | router |
| **router** | Decide if bot should respond | Message, context | Decision event | buildContext OR observe |
| **buildContext** | Assemble context for LLM | Message history, system prompt | Context assembled | callLLM |
| **callLLM** | Invoke LLM client | Context, messages | LLM response | respond |
| **respond** | Send Discord message | LLM response, channel info | Message sent | finalize |
| **observe** | Silent observation (no response) | Message data | Logged | finalize |
| **finalize** | Clean up and complete job | Job state | Job marked complete | (end) |

---

## 2. Statechart Datamodel

### 2.1 Data Elements
```xml
<datamodel>
  <!-- Job Context -->
  <data id="jobId" expr="''"/>
  <data id="channelId" expr="''"/>
  <data id="userId" expr="''"/>
  <data id="messageId" expr="''"/>
  <data id="messageContent" expr="''"/>
  <data id="botMentioned" expr="false"/>
  
  <!-- Router Decision -->
  <data id="shouldRespond" expr="false"/>
  <data id="routerReason" expr="''"/>
  
  <!-- Context Building -->
  <data id="messageHistory" expr="[]"/>
  <data id="systemPrompt" expr="''"/>
  <data id="contextAssembled" expr="false"/>
  
  <!-- LLM Request/Response -->
  <data id="llmRequest" expr="null"/>
  <data id="llmResponse" expr="null"/>
  <data id="llmError" expr="null"/>
  
  <!-- Discord Response -->
  <data id="discordResponse" expr="null"/>
  <data id="responseError" expr="null"/>
  
  <!-- Metadata -->
  <data id="startTime" expr="Date.now()"/>
  <data id="processingTime" expr="0"/>
</datamodel>
```

---

## 3. Worker Implementation Strategy

### 3.1 Statechart Execution Flow

**Worker receives job:**
1. Load job from Redis
2. Create new statechart instance
3. Initialize datamodel with job data
4. Start statechart execution
5. Listen for state changes
6. Execute handler for each state
7. Transition to next state
8. Repeat until final state

### 3.2 State Handler Pattern

Each state has a corresponding handler method:

```typescript
private async handleIntake(): Promise<void>
private async handleRouter(): Promise<void>
private async handleBuildContext(): Promise<void>
private async handleCallLLM(): Promise<void>
private async handleRespond(): Promise<void>
private async handleObserve(): Promise<void>
private async handleFinalize(): Promise<void>
```

### 3.3 Statechart Event Triggering

After each handler completes, trigger the appropriate transition:

```typescript
// In router handler:
if (shouldRespond) {
  this.statechart.send({ type: 'should_respond' });
} else {
  this.statechart.send({ type: 'should_observe' });
}
```

---

## 4. Implementation Files

### 4.1 Files to Create

**`src/agents/worker/statechart-handlers.ts`** (NEW)
- State handler functions
- Helper utilities for data transformation
- LLM invocation logic
- Discord response formatting

### 4.2 Files to Update

**`statecharts/base-agent.xml`**
- Replace skeletal structure with complete MVP flow
- Define all states and transitions
- Populate datamodel

**`src/agents/worker/index.ts`**
- Replace `// TODO: Job Processing` with statechart execution
- Add state change listeners
- Call appropriate handlers for each state

**`src/agents/pool.ts`**
- Load statechart XML from file
- Pass to worker config

---

## 5. Data Flow Example

### Message Processing Journey

```
Discord Message
    ↓
MessageCreate event handler
    ↓
Create Job: { action: 'chat', payload: { channelId, userId, messageId, ... } }
    ↓
Add to Worker Pool queue
    ↓
Worker receives job
    ↓
[INTAKE] Load job data → populate statechart datamodel
    ↓
[ROUTER] Decide: @mentioned? reply? question? → send event
    ↓
[BUILD_CONTEXT] Fetch message history, assemble context
    ↓
[CALL_LLM] Invoke LLM with context
    ↓
[RESPOND] Send Discord message with LLM response
    ↓
[FINALIZE] Clean up, mark job complete
    ↓
Worker returns to IDLE state
```

---

## 6. Error Handling Strategy

### 6.1 Error States

Each state can encounter errors:
- **intake**: Job not found in Redis
- **router**: Decision logic fails
- **buildContext**: Message history unavailable
- **callLLM**: LLM API error
- **respond**: Discord API error
- **finalize**: Cleanup fails

### 6.2 Error Recovery

- Log error with context
- Store error in datamodel
- Transition to finalize state
- Mark job as failed
- Return error response to pool

---

## 7. Key Design Decisions

1. **Statechart as Orchestrator**: Statechart drives the flow, worker executes handlers
2. **Datamodel as Context**: All state data stored in statechart datamodel
3. **Event-Driven Transitions**: Handlers send events to trigger transitions
4. **Separation of Concerns**: Handlers in separate file for maintainability
5. **Simple MVP**: No tool calling, no knowledge extraction, no complex logic
6. **Logging**: Each state logs entry/exit for debugging

---

## 8. Testing Strategy

### 8.1 Unit Tests
- Test each handler function independently
- Mock LLM clients and Redis
- Verify datamodel updates

### 8.2 Integration Tests
- Test complete flow with mock Discord message
- Verify state transitions
- Verify LLM invocation
- Verify Discord response

### 8.3 Manual Testing
- Send @mention in Discord
- Send question (contains "?")
- Send reply to bot message
- Verify bot responds appropriately

