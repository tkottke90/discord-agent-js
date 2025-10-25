# Phase 1.1 File Structure & Changes

## Complete File Overview

### 📁 Project Structure After Phase 1.1

```
discord-agent-js/
├── docs/
│   ├── Phase-1.1-Index.md                    ✨ NEW
│   ├── Phase-1.1-Summary.md                  ✨ NEW
│   ├── Phase-1.1-Design.md                   ✨ NEW
│   ├── Phase-1.1-Technical-Spec.md           ✨ NEW
│   ├── Phase-1.1-Statechart-XML.md           ✨ NEW
│   ├── Phase-1.1-Code-Examples.md            ✨ NEW
│   ├── Phase-1.1-File-Structure.md           ✨ NEW
│   ├── DESIGN-COMPLETE.md                    ✨ NEW
│   ├── MVP-Roadmap.md
│   └── Discord Agent Design Overview.md
│
├── statecharts/
│   └── base-agent.xml                        🔄 UPDATE
│
├── src/
│   ├── agents/
│   │   ├── worker/
│   │   │   ├── index.ts                      🔄 UPDATE
│   │   │   ├── statechart-handlers.ts        ✨ NEW
│   │   │   ├── utilities.ts
│   │   │   └── README.md
│   │   ├── pool.ts                           🔄 UPDATE
│   │   ├── job.ts
│   │   ├── index.ts
│   │   ├── types/
│   │   │   ├── pool.ts                       ✅ NO CHANGE
│   │   │   ├── worker.ts
│   │   │   └── client.ts
│   │   └── llm-clients/
│   │       ├── ollama.client.ts
│   │       └── digital-ocean.client.ts
│   ├── discord/
│   ├── controllers/
│   ├── middleware/
│   ├── utils/
│   ├── types/
│   ├── interfaces/
│   ├── app.ts
│   ├── index.ts
│   └── constants.ts
│
└── package.json
```

---

## 📝 Detailed File Changes

### 1. **statecharts/base-agent.xml** (UPDATE)

**Current State**: Skeletal structure with incomplete states
**New State**: Complete MVP flow with 7 states

**Changes**:
- Replace entire file content
- Add global datamodel with 15+ data elements
- Define 7 states: intake, router, buildContext, callLLM, respond, observe, finalize
- Add transitions between states
- Add logging in each state

**Size**: ~150 lines
**Complexity**: Medium

**Key Sections**:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<scxml ...>
  <datamodel>
    <!-- 15+ data elements -->
  </datamodel>
  
  <state id="intake">...</state>
  <state id="router">...</state>
  <state id="buildContext">...</state>
  <state id="callLLM">...</state>
  <state id="respond">...</state>
  <state id="observe">...</state>
  <state id="finalize">...</state>
  
  <final id="done" />
</scxml>
```

---

### 2. **src/agents/worker/index.ts** (UPDATE)

**Current State**: Has `// TODO: Job Processing` placeholder
**New State**: Complete statechart execution logic

**Changes**:
- Replace TODO with statechart execution
- Add `setupStateListeners()` method
- Add `handleStateChange()` method
- Add `initializeDatamodel()` method
- Add `waitForCompletion()` method
- Import handlers from statechart-handlers.ts

**Size**: ~100 lines added
**Complexity**: High

**Key Methods**:
```typescript
async processJob(jobId: string)
private setupStateListeners()
private async handleStateChange(state: any)
private initializeDatamodel(job: Job)
private waitForCompletion(): Promise<void>
```

---

### 3. **src/agents/worker/statechart-handlers.ts** (CREATE)

**Purpose**: State handler functions
**New File**: Complete implementation

**Size**: ~300 lines
**Complexity**: High

**Key Functions**:
```typescript
export class StatechartHandlers {
  async handleIntake(): Promise<void>
  async handleRouter(): Promise<void>
  async handleBuildContext(): Promise<void>
  async handleCallLLM(): Promise<void>
  async handleRespond(): Promise<void>
  async handleObserve(): Promise<void>
  async handleFinalize(): Promise<void>
  
  private async fetchMessageHistory()
  private getSystemPrompt()
}
```

**Responsibilities**:
- Load job data into statechart
- Decide if bot should respond
- Assemble context for LLM
- Invoke LLM client
- Send Discord message
- Log silent observations
- Clean up and finalize

---

### 4. **src/agents/pool.ts** (UPDATE)

**Current State**: Doesn't pass statechart to workers
**New State**: Loads and passes statechart XML

**Changes**:
- Add `loadStatechartXML()` method
- Update `addWorker()` to load and pass statechart
- Add statechart property to WorkerConfig

**Size**: ~20 lines added
**Complexity**: Low

**Key Changes**:
```typescript
public addWorker(workerId: string = crypto.randomUUID()) {
  const statechartXML = this.loadStatechartXML();
  
  const workerConfig: WorkerConfig = {
    workerId,
    redis: ConfigurationFile.get<RedisConfig>('cache'),
    llmClients: ConfigurationFile.get<LLMClientMap>('llmClients'),
    statechart: statechartXML,  // ADD THIS
  };
  // ...
}

private loadStatechartXML(): string {
  // Load from file system
}
```

---

### 5. **src/agents/types/pool.ts** (VERIFY)

**Current State**: Already has statechart property
**New State**: No changes needed

**Status**: ✅ Already correct

```typescript
export interface WorkerConfig {
  workerId: string;
  redis: RedisConfig;
  llmClients: LLMClientMap;
  statechart: string;  // ✅ Already present
}
```

---

## 📊 Summary of Changes

| File | Action | Lines | Complexity | Priority |
|------|--------|-------|-----------|----------|
| base-agent.xml | UPDATE | ~150 | Medium | 🔴 High |
| worker/index.ts | UPDATE | ~100 | High | 🔴 High |
| statechart-handlers.ts | CREATE | ~300 | High | 🔴 High |
| pool.ts | UPDATE | ~20 | Low | 🔴 High |
| types/pool.ts | VERIFY | 0 | N/A | 🟢 Low |

**Total New Code**: ~570 lines
**Total Modified Code**: ~120 lines
**Total Changes**: ~690 lines

---

## 🔄 Implementation Order

### Phase 1: XML Structure
1. Create new `statecharts/base-agent.xml`
2. Validate XML structure
3. Test with StateChart.fromXML()

### Phase 2: Worker Execution
1. Update `src/agents/worker/index.ts`
2. Add state listeners
3. Add datamodel initialization
4. Test state transitions

### Phase 3: State Handlers
1. Create `src/agents/worker/statechart-handlers.ts`
2. Implement all handler functions
3. Test each handler independently
4. Test complete flow

### Phase 4: Pool Integration
1. Update `src/agents/pool.ts`
2. Load statechart XML
3. Pass to worker config
4. Test end-to-end

---

## 🧪 Testing Points

### Unit Tests
- Each handler function
- Datamodel updates
- Event sending
- Error handling

### Integration Tests
- Complete statechart flow
- State transitions
- LLM invocation
- Discord response

### Manual Tests
- @mention response
- Question detection
- Silent observation
- Error scenarios

---

## 📋 Checklist

### Before Implementation
- [ ] Review all design documents
- [ ] Understand statechart flow
- [ ] Understand handler pattern
- [ ] Understand datamodel structure

### During Implementation
- [ ] Create base-agent.xml
- [ ] Update worker/index.ts
- [ ] Create statechart-handlers.ts
- [ ] Update pool.ts
- [ ] Write unit tests
- [ ] Write integration tests

### After Implementation
- [ ] All tests pass
- [ ] Manual testing complete
- [ ] Code review approved
- [ ] Documentation updated

---

## 🚀 Deployment

### Pre-Deployment
- [ ] All tests passing
- [ ] Code review approved
- [ ] Manual testing complete
- [ ] Performance acceptable

### Deployment
- [ ] Update base-agent.xml
- [ ] Deploy worker code
- [ ] Deploy pool code
- [ ] Monitor logs

### Post-Deployment
- [ ] Monitor error rates
- [ ] Monitor response times
- [ ] Verify bot responses
- [ ] Check logs for issues

---

## 📚 Related Files

**Not Modified**:
- src/discord/message.events.ts (already creates jobs correctly)
- src/agents/job.ts (already works)
- src/agents/index.ts (already exports pool)
- src/agents/llm-clients/* (already implemented)
- src/redis.ts (already works)
- src/app.ts (already works)

**Already Correct**:
- src/agents/types/worker.ts (has correct types)
- src/agents/types/client.ts (has correct interfaces)
- src/agents/types/pool.ts (has statechart property)

---

## 🎯 Success Indicators

After implementation:
- ✅ Worker processes jobs through statechart
- ✅ All 7 states execute correctly
- ✅ LLM is called and response captured
- ✅ Discord messages are sent
- ✅ Errors are handled gracefully
- ✅ Logs show complete flow
- ✅ Tests pass

