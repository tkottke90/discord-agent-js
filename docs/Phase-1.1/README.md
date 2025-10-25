# Phase 1.1: Complete StateChart Implementation

**Status**: Design Complete ✅ | **Ready**: Implementation | **Created**: 2025-10-20

---

## 🎯 What We're Building

A complete message processing pipeline using statecharts that:
1. Receives Discord messages as jobs
2. Decides whether to respond or observe
3. Builds context from message history
4. Calls LLM for response generation
5. Sends response back to Discord
6. Cleans up and completes the job

### MVP Scope
- ✅ Simple decision logic (no LLM-based router)
- ✅ Basic context building (last 20 messages)
- ✅ Single LLM call per message
- ✅ Discord message sending
- ❌ No tool calling
- ❌ No knowledge extraction
- ❌ No advanced memory systems

---

## 🏗️ Architecture Overview

### 7-State Statechart Flow
```
intake → router → buildContext → callLLM → respond → finalize
                      ↓
                    observe → finalize
```

### Key Design Decisions
- **Event-Driven**: Handlers send events to trigger transitions
- **Datamodel-Centric**: All state data stored in statechart datamodel
- **Separation of Concerns**: XML defines structure, TypeScript defines behavior
- **Fully Testable**: Unit, integration, and manual testing strategies

### Data Flow
```
Discord Message
  ↓
Job Created (Redis)
  ↓
Worker Processes Through Statechart
  ├─ intake: Load job data
  ├─ router: Decide respond/observe
  ├─ buildContext: Assemble context (if responding)
  ├─ callLLM: Invoke LLM (if responding)
  ├─ respond: Send Discord message (if responding)
  ├─ observe: Silent observation (if not responding)
  └─ finalize: Clean up
  ↓
Job Complete
```

---

## 📁 Files to Create/Update

### 1. **statecharts/base-agent.xml** (UPDATE)
**Current**: Skeletal structure with incomplete states
**New**: Complete MVP flow with 7 states and full datamodel
**Size**: ~150 lines | **Complexity**: Medium

### 2. **src/agents/worker/statechart-handlers.ts** (CREATE)
**Purpose**: State handler functions
**Size**: ~300 lines | **Complexity**: High

**Functions**:
- `handleIntake()` - Load job data
- `handleRouter()` - Decide respond/observe
- `handleBuildContext()` - Assemble context
- `handleCallLLM()` - Invoke LLM
- `handleRespond()` - Send Discord message
- `handleObserve()` - Silent observation
- `handleFinalize()` - Clean up

### 3. **src/agents/worker/index.ts** (UPDATE)
**Current**: Has `// TODO: Job Processing` placeholder
**New**: Statechart execution with state listeners
**Size**: ~100 lines added | **Complexity**: High

**Changes**:
- Replace TODO with statechart execution logic
- Add `setupStateListeners()` method
- Add `handleStateChange()` method
- Add `initializeDatamodel()` method
- Import and use handlers from statechart-handlers.ts

### 4. **src/agents/pool.ts** (UPDATE)
**Current**: Doesn't pass statechart to workers
**New**: Load and pass statechart XML
**Size**: ~20 lines added | **Complexity**: Low

**Changes**:
- Load statechart XML from file in `addWorker()`
- Pass XML string to worker config

### 5. **src/agents/types/pool.ts** (VERIFY)
**Status**: Already has `statechart: string` property ✅
**No changes needed**

---

## 📊 State Handlers Overview

| Handler | Input | Output | Next State |
|---------|-------|--------|-----------|
| `handleIntake()` | Job from Redis | Datamodel populated | router |
| `handleRouter()` | Message content | Decision event | buildContext OR observe |
| `handleBuildContext()` | Channel ID | Context assembled | callLLM |
| `handleCallLLM()` | Context | LLM response | respond |
| `handleRespond()` | LLM response | Discord message sent | finalize |
| `handleObserve()` | Message data | Logged | finalize |
| `handleFinalize()` | Job state | Cleanup done | (end) |

---

## 💻 Key Implementation Patterns

### Statechart Initialization
```typescript
// In Worker.processJob()
const job = await this.loadJob(jobId);
this.statechart.start();
this.setupStateListeners();
this.initializeDatamodel(job);
```

### State Listener Pattern
```typescript
private setupStateListeners() {
  this.statechart.onStateChange((state) => {
    this.handleStateChange(state);
  });
}

private async handleStateChange(state: any) {
  switch(state.name) {
    case 'intake': await this.handleIntake(); break;
    case 'router': await this.handleRouter(); break;
    // ... etc
  }
}
```

### Event Triggering
```typescript
// In handler, after logic completes:
this.statechart.send({ type: 'should_respond' });
this.statechart.send({ type: 'llm_response_received' });
```

### Datamodel Access
```typescript
// Read
const shouldRespond = this.statechart.data.shouldRespond;

// Write
this.statechart.data.llmResponse = response;
```

---

## 📋 Implementation Checklist

### Phase 1.1 Tasks

**✅ Task 1: Design simplified statechart XML** (COMPLETE)
- [x] Design 7-state flow
- [x] Define datamodel
- [x] Create XML template
- [x] Document structure

**⏳ Task 2: Implement statechart execution in worker** (NEXT)
- [ ] Update worker/index.ts
- [ ] Add state listeners
- [ ] Add datamodel initialization
- [ ] Test state transitions

**⏳ Task 3: Implement LLM invocation from statechart** (NEXT)
- [ ] Create statechart-handlers.ts
- [ ] Implement all handlers
- [ ] Test LLM integration
- [ ] Test Discord response

### Supporting Tasks
- [ ] Update src/agents/pool.ts to load statechart XML
- [ ] Verify src/agents/types/pool.ts has statechart property
- [ ] Write unit tests for handlers
- [ ] Write integration tests for complete flow
- [ ] Manual testing with Discord

---

## 🧪 Testing Strategy

### Unit Tests
- Test each handler independently
- Mock LLM clients and Redis
- Verify datamodel updates
- Test error scenarios

### Integration Tests
- Test complete flow with mock message
- Verify state transitions
- Verify LLM invocation
- Verify Discord response

### Manual Testing
- Send @mention → bot responds
- Send question (with "?") → bot responds
- Send normal message → bot observes
- Verify response content is relevant

---

## ✅ Success Criteria

- ✅ Worker can process a job through complete statechart flow
- ✅ LLM is called successfully and response is captured
- ✅ State transitions work correctly
- ✅ Bot responds to @mentions
- ✅ Bot responds to questions
- ✅ Bot observes silently for other messages
- ✅ Errors are logged and handled gracefully

---

## 🚀 Getting Started

### For Developers
1. Read this README (you're here!)
2. Review **[Phase-1.1-Design.md](Phase-1.1-Design.md)** for detailed architecture (10 min)
3. Check **[Phase-1.1-Statechart-XML.md](Phase-1.1-Statechart-XML.md)** for XML template (5 min)
4. Use **[Phase-1.1-Code-Examples.md](Phase-1.1-Code-Examples.md)** while coding
5. Reference **[Phase-1.1-Technical-Spec.md](Phase-1.1-Technical-Spec.md)** as needed

### For Reviewers
1. Read this README for overview
2. Review **[Phase-1.1-Design.md](Phase-1.1-Design.md)** for architecture
3. Check **[Phase-1.1-Statechart-XML.md](Phase-1.1-Statechart-XML.md)** for structure
4. Verify against **[Phase-1.1-Technical-Spec.md](Phase-1.1-Technical-Spec.md)**

### For Testers
1. Read this README for success criteria
2. Review **[Phase-1.1-Design.md](Phase-1.1-Design.md)** for test strategy
3. Use **[Phase-1.1-Code-Examples.md](Phase-1.1-Code-Examples.md)** to understand flow

---

## 📚 Detailed Documentation

### Core Design Documents

**[Phase-1.1-Design.md](Phase-1.1-Design.md)** - Architecture & Design Decisions
- State diagram with visual flow
- State descriptions and purposes
- Statechart datamodel structure
- Worker implementation strategy
- State handler pattern
- Error handling strategy
- Testing strategy

**[Phase-1.1-Technical-Spec.md](Phase-1.1-Technical-Spec.md)** - Implementation Details
- Statechart initialization
- State listeners and event handling
- Datamodel access patterns
- Handler function signatures
- Error handling details
- Logging strategy
- Performance considerations

**[Phase-1.1-Statechart-XML.md](Phase-1.1-Statechart-XML.md)** - XML Template
- Complete XML template ready to use
- Global datamodel definition
- All 7 states with transitions
- Logging in each state
- State transition summary

**[Phase-1.1-Code-Examples.md](Phase-1.1-Code-Examples.md)** - Code Snippets
- Worker statechart execution code
- State handlers implementation
- Pool update code
- Integration points
- Ready-to-use code snippets

### Reference Documents

**[Phase-1.1-File-Structure.md](Phase-1.1-File-Structure.md)** - File Changes
- Complete file overview
- Detailed file changes
- Implementation order
- Testing points
- Deployment checklist

**[PHASE-1.1-DESIGN-OVERVIEW.md](PHASE-1.1-DESIGN-OVERVIEW.md)** - Complete Package
- Complete package summary
- Design quality metrics
- Learning path
- Key insights

**[FOLDER-STRUCTURE.md](FOLDER-STRUCTURE.md)** - Folder Organization
- Document categories
- Navigation guide
- Document relationships

---

## 📊 Key Metrics

### Statechart Structure
- **States**: 7 (intake, router, buildContext, callLLM, respond, observe, finalize)
- **Transitions**: 10+
- **Data Elements**: 15+
- **Events**: 8+

### Code Structure
- **Files to Create**: 1 (statechart-handlers.ts)
- **Files to Update**: 3 (base-agent.xml, worker/index.ts, pool.ts)
- **Lines of Code**: ~570 new, ~120 modifications (~690 total)
- **Test Coverage**: Unit + Integration

### Complexity
- **XML**: Medium (structured, well-defined)
- **TypeScript**: High (async, state management)
- **Integration**: Medium (worker pool, LLM clients, Discord)

---

## 🔗 Related Documentation

- **[MVP-Roadmap.md](../MVP-Roadmap.md)** - Overall project roadmap
- **[Discord Agent Design Overview.md](../Discord%20Agent%20Design%20Overview.md)** - System architecture

---

## 📝 Next Steps After Phase 1.1

1. **Phase 1.2**: Router Decision Logic
   - Implement participation frequency tracking
   - Add response thresholds
   - Reduce response likelihood when dominating

2. **Phase 1.3**: Context Building
   - Implement message history retrieval
   - Implement basic system prompt
   - Implement context assembly

3. **Phase 1.4**: Response Generation & Sending
   - Implement response generation
   - Implement Discord response sending
   - Add basic error handling

---

## 💡 Quick Reference

### Questions?
- **"How does it work?"** → [Phase-1.1-Design.md](Phase-1.1-Design.md)
- **"What do I code?"** → [Phase-1.1-Code-Examples.md](Phase-1.1-Code-Examples.md)
- **"What's the XML?"** → [Phase-1.1-Statechart-XML.md](Phase-1.1-Statechart-XML.md)
- **"What are the details?"** → [Phase-1.1-Technical-Spec.md](Phase-1.1-Technical-Spec.md)
- **"How do files change?"** → [Phase-1.1-File-Structure.md](Phase-1.1-File-Structure.md)

### Implementation Order
1. Create/update `statecharts/base-agent.xml`
2. Update `src/agents/worker/index.ts`
3. Create `src/agents/worker/statechart-handlers.ts`
4. Update `src/agents/pool.ts`
5. Write tests
6. Manual testing

---

## ✨ Design Quality

This design is:
- ✅ **Complete**: All aspects covered
- ✅ **Detailed**: Ready for implementation
- ✅ **Practical**: Based on existing codebase
- ✅ **Testable**: Clear success criteria
- ✅ **Maintainable**: Well-documented
- ✅ **Extensible**: Easy to enhance

---

**Last Updated**: 2025-10-20
**Phase**: 1.1 - Complete StateChart Implementation
**Status**: Design Complete, Ready for Implementation

