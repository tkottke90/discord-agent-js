# Phase 1.1 Statechart XML Structure

## Complete XML Template

This document shows the complete structure of the MVP statechart XML that will replace `statecharts/base-agent.xml`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<scxml 
  xmlns="http://www.w3.org/2005/07/scxml"
  version="1.0"
  datamodel="ecmascript"
  name="discord-agent-mvp"
  initial="intake"
>
  <!-- ============================================
       GLOBAL DATAMODEL
       All data shared across states
       ============================================ -->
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

  <!-- ============================================
       INTAKE STATE
       Load job data into statechart
       ============================================ -->
  <state id="intake">
    <onentry>
      <log expr="'Entering intake state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting intake state'" />
    </onexit>
    
    <transition event="job_loaded" target="router" />
  </state>

  <!-- ============================================
       ROUTER STATE
       Decide: should respond or observe?
       ============================================ -->
  <state id="router">
    <onentry>
      <log expr="'Entering router state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting router state'" />
    </onexit>
    
    <!-- Transitions based on router decision -->
    <transition event="should_respond" target="buildContext" />
    <transition event="should_observe" target="observe" />
  </state>

  <!-- ============================================
       BUILD CONTEXT STATE
       Assemble context for LLM
       ============================================ -->
  <state id="buildContext">
    <onentry>
      <log expr="'Entering buildContext state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting buildContext state'" />
    </onexit>
    
    <transition event="context_ready" target="callLLM" />
    <transition event="context_error" target="finalize" />
  </state>

  <!-- ============================================
       CALL LLM STATE
       Invoke LLM client
       ============================================ -->
  <state id="callLLM">
    <onentry>
      <log expr="'Entering callLLM state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting callLLM state'" />
    </onexit>
    
    <transition event="llm_response_received" target="respond" />
    <transition event="llm_error" target="finalize" />
  </state>

  <!-- ============================================
       RESPOND STATE
       Send Discord message
       ============================================ -->
  <state id="respond">
    <onentry>
      <log expr="'Entering respond state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting respond state'" />
    </onexit>
    
    <transition event="message_sent" target="finalize" />
    <transition event="send_error" target="finalize" />
  </state>

  <!-- ============================================
       OBSERVE STATE
       Silent observation (no response)
       ============================================ -->
  <state id="observe">
    <onentry>
      <log expr="'Entering observe state'" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting observe state'" />
    </onexit>
    
    <transition event="observation_logged" target="finalize" />
  </state>

  <!-- ============================================
       FINALIZE STATE
       Clean up and complete job
       ============================================ -->
  <state id="finalize">
    <onentry>
      <log expr="'Entering finalize state'" />
      <assign location="processingTime" expr="Date.now() - startTime" />
    </onentry>
    
    <onexit>
      <log expr="'Exiting finalize state'" />
    </onexit>
    
    <transition target="done" />
  </state>

  <!-- ============================================
       FINAL STATE
       Job processing complete
       ============================================ -->
  <final id="done" />
</scxml>
```

## Key Design Points

### 1. Datamodel Initialization
- All data elements initialized to empty/null
- Worker populates with job data in `handleIntake()`
- Data persists across state transitions

### 2. State Transitions
- Each state has explicit transitions
- Transitions triggered by events sent from worker
- Error transitions go directly to finalize

### 3. Logging
- Each state logs entry/exit for debugging
- Helps trace execution flow in logs

### 4. Event-Driven Flow
- Worker sends events to trigger transitions
- Statechart doesn't execute code directly
- Worker handles all business logic

### 5. Error Handling
- Error events transition to finalize
- Error details stored in datamodel
- Worker logs errors with context

## State Transition Summary

```
intake
  ↓ (job_loaded)
router
  ├─ (should_respond) → buildContext
  │                      ↓ (context_ready)
  │                      callLLM
  │                        ├─ (llm_response_received) → respond
  │                        │                             ↓ (message_sent)
  │                        │                             finalize
  │                        └─ (llm_error) → finalize
  │
  └─ (should_observe) → observe
                          ↓ (observation_logged)
                          finalize
                            ↓
                            done
```

## Notes for Implementation

1. **Worker Responsibility**: Worker code handles all state logic
2. **Statechart Responsibility**: Orchestrates flow and stores data
3. **Separation**: XML defines structure, TypeScript defines behavior
4. **Extensibility**: New states can be added without changing worker code
5. **Testability**: Each state can be tested independently

