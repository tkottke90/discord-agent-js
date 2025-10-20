# Discord Agent MVP Roadmap

## Overview

This roadmap outlines a **simple, deployable MVP** for the Discord Agent that focuses on core functionality while deferring advanced features for future iterations. The goal is to get a working bot into production that can respond to messages intelligently without overwhelming complexity.

---

## MVP Scope

### ✅ What's Already Implemented
- Worker Pool system with NodeJS Worker Threads
- Job queue system backed by Redis
- LLM client abstractions (Ollama, DigitalOcean AI)
- Discord message event handlers
- Basic statechart structure (base-agent.xml)
- Express server foundation
- Priority-based job processing

### 🎯 MVP Goals
1. Bot can receive Discord messages and respond intelligently
2. Bot uses a simple decision model to determine when to respond
3. Bot maintains basic conversation context
4. System is observable and debuggable
5. System can be deployed to production safely

### ❌ Out of Scope for MVP
- Self-improvement / StateChart modification
- Advanced memory systems (Neo4j, Graph RAG)
- Personality configuration system
- Tool/function calling framework
- Multi-source input (HTTP endpoints)
- Advanced observability (Prometheus, Grafana)
- Privacy controls (`/forget-me`, `/spell-invisibility`)
- TTS/Voice features

---

## Phase 1: Core Message Processing (Week 1-2)

### 1.1 Complete StateChart Implementation
**Goal:** Implement a working message processing flow using the statechart

**Tasks:**
- [ ] Design simplified statechart flow for MVP
  - States: `intake` → `router` → `buildContext` → `callLLM` → `respond` → `finalize`
  - Skip complex features like tool calling, knowledge extraction
- [ ] Implement statechart execution in worker
  - Connect statechart states to worker methods
  - Handle state transitions and data passing
- [ ] Implement LLM invocation from statechart
  - Read prompt data from statechart state
  - Call appropriate LLM client
  - Store response back in statechart data

**Acceptance Criteria:**
- Worker can process a job through the complete statechart flow
- LLM is called successfully and response is captured
- State transitions work correctly

### 1.2 Router Decision Logic
**Goal:** Implement simple logic to decide when bot should respond

**Tasks:**
- [ ] Implement basic router logic (no LLM for MVP)
  - Respond if bot is @mentioned
  - Respond if message is a reply to bot's message
  - Respond if message contains "?" (simple question detection)
  - Otherwise, observe silently
- [ ] Add participation frequency tracking
  - Track last N messages in channel
  - Calculate bot's participation ratio
  - Reduce response likelihood if bot is dominating conversation
- [ ] Configure response thresholds
  - Add configuration for participation window (default: 10 messages)
  - Add configuration for max participation ratio (default: 40%)

**Acceptance Criteria:**
- Bot responds to @mentions consistently
- Bot responds to replies to its messages
- Bot responds to questions (basic detection)
- Bot becomes less chatty when it's dominating the conversation

### 1.3 Context Building
**Goal:** Provide LLM with relevant conversation context

**Tasks:**
- [ ] Implement message history retrieval
  - Fetch last N messages from Redis (default: 20)
  - Format messages for LLM context
- [ ] Implement basic system prompt
  - Define bot's role and behavior
  - Include current participation ratio in prompt
- [ ] Implement context assembly
  - Combine system prompt + message history + current message
  - Ensure context fits within token limits

**Acceptance Criteria:**
- LLM receives recent conversation history
- Context includes system prompt with bot instructions
- Context stays within token limits (basic truncation if needed)

### 1.4 Response Generation & Sending
**Goal:** Generate and send responses to Discord

**Tasks:**
- [ ] Implement response generation
  - Call LLM with assembled context
  - Parse LLM response
- [ ] Implement Discord response sending
  - Send message to appropriate channel
  - Handle errors gracefully (permissions, rate limits)
- [ ] Add basic error handling
  - Log errors with context
  - Fail gracefully without crashing worker

**Acceptance Criteria:**
- Bot sends responses to Discord successfully
- Responses are contextually relevant
- Errors are logged and handled gracefully

---

## Phase 2: Storage & Persistence (Week 2-3)

### 2.1 Message Storage (Redis)
**Goal:** Store messages for context building

**Tasks:**
- [ ] Implement message storage on intake
  - Store message content, author, timestamp, channel
  - Use Redis lists for per-channel message history
  - Set TTL for automatic cleanup (default: 7 days for MVP)
- [ ] Implement message retrieval
  - Fetch last N messages from channel
  - Format for context building
- [ ] Add bot message storage
  - Store bot's own messages for context
  - Track which messages bot has sent

**Acceptance Criteria:**
- Messages are stored in Redis on receipt
- Message history can be retrieved for context
- Old messages are automatically cleaned up

### 2.2 Participation Tracking
**Goal:** Track bot participation to avoid spam

**Tasks:**
- [ ] Implement participation counter
  - Track bot messages vs total messages in window
  - Store in Redis per channel
  - Update on each message
- [ ] Implement participation ratio calculation
  - Calculate ratio from stored data
  - Provide to router for decision making
- [ ] Add participation-based throttling
  - Increase response threshold when participation is high
  - Decrease when participation is low

**Acceptance Criteria:**
- Bot tracks its participation ratio per channel
- Router uses participation ratio in decisions
- Bot becomes less chatty when dominating conversation

---

## Phase 3: Observability & Debugging (Week 3-4)

### 3.1 Structured Logging
**Goal:** Make system debuggable and observable

**Tasks:**
- [ ] Implement JSON Lines logging
  - All logs in structured JSON format
  - Include context (jobId, channelId, userId, etc.)
  - Include timing information
- [ ] Add log levels
  - ERROR: Failures and exceptions
  - WARN: Potential issues
  - INFO: Important events (job started/completed, LLM calls)
  - DEBUG: Detailed debugging info
- [ ] Log key events
  - Job received
  - Router decision (respond/observe)
  - LLM call (with token counts)
  - Response sent
  - Errors

**Acceptance Criteria:**
- All logs are in JSON Lines format
- Logs include relevant context for debugging
- Can trace a job through the entire pipeline via logs

### 3.2 Basic Metrics
**Goal:** Track system health and performance

**Tasks:**
- [ ] Implement basic metric tracking
  - Jobs processed (counter)
  - Jobs failed (counter)
  - LLM calls (counter)
  - Response time (histogram)
- [ ] Store metrics in Redis
  - Use Redis counters and sorted sets
  - Implement simple aggregation
- [ ] Add metrics endpoint
  - `/metrics` endpoint returning JSON
  - Include current metrics and recent history

**Acceptance Criteria:**
- System tracks basic metrics
- Metrics are accessible via HTTP endpoint
- Can monitor system health via metrics

### 3.3 Health Checks
**Goal:** Enable deployment health monitoring

**Tasks:**
- [ ] Enhance `/healthcheck` endpoint
  - Check Redis connection
  - Check worker pool status
  - Check Discord connection
  - Return detailed health status
- [ ] Add readiness check
  - Separate endpoint for readiness vs liveness
  - `/ready` returns 200 only when fully initialized

**Acceptance Criteria:**
- Health check endpoint reports system status
- Can use health checks for deployment monitoring
- Readiness check prevents traffic before initialization

---

## Phase 4: Configuration & Deployment (Week 4)

### 4.1 Configuration Management
**Goal:** Make system configurable without code changes

**Tasks:**
- [ ] Document all configuration options
  - Create configuration reference document
  - Include defaults and valid ranges
- [ ] Add environment variable overrides
  - Support env vars for all config options
  - Follow standard naming conventions
- [ ] Validate configuration on startup
  - Check required values are present
  - Validate value ranges
  - Fail fast with clear error messages

**Acceptance Criteria:**
- All configuration options are documented
- Can configure via environment variables
- Invalid configuration fails with clear errors

### 4.2 Docker & Deployment
**Goal:** Package for production deployment

**Tasks:**
- [ ] Optimize Dockerfile
  - Multi-stage build for smaller image
  - Include only production dependencies
  - Set appropriate user permissions
- [ ] Create docker-compose for production
  - Include Redis service
  - Configure networking
  - Set resource limits
- [ ] Document deployment process
  - Prerequisites
  - Environment variables
  - Deployment steps
  - Troubleshooting guide

**Acceptance Criteria:**
- Docker image builds successfully
- Can deploy via docker-compose
- Deployment is documented

### 4.3 Testing
**Goal:** Ensure system works correctly

**Tasks:**
- [ ] Write unit tests for core logic
  - Router decision logic
  - Context building
  - Message formatting
- [ ] Write integration tests
  - End-to-end job processing
  - Discord message handling
  - LLM integration
- [ ] Manual testing checklist
  - Test all response triggers
  - Test error scenarios
  - Test under load

**Acceptance Criteria:**
- Core logic has unit test coverage
- Integration tests pass
- Manual testing checklist completed

---

## Phase 5: Production Readiness (Week 5)

### 5.1 Error Handling & Recovery
**Goal:** Handle failures gracefully

**Tasks:**
- [ ] Implement job retry logic
  - Retry failed jobs with exponential backoff
  - Max retry limit (default: 3)
  - Dead letter queue for permanently failed jobs
- [ ] Implement worker recovery
  - Detect crashed workers
  - Restart workers automatically
  - Reassign jobs from crashed workers
- [ ] Add circuit breakers
  - Detect LLM API failures
  - Temporarily disable failing LLM clients
  - Fallback to alternative clients if available

**Acceptance Criteria:**
- Failed jobs are retried automatically
- Crashed workers are restarted
- System degrades gracefully when LLM APIs fail

### 5.2 Rate Limiting & Resource Management
**Goal:** Prevent resource exhaustion

**Tasks:**
- [ ] Implement Discord rate limiting
  - Respect Discord API rate limits
  - Queue messages if rate limited
  - Log rate limit events
- [ ] Implement LLM rate limiting
  - Limit concurrent LLM calls
  - Queue requests if at limit
  - Track token usage
- [ ] Add resource monitoring
  - Monitor memory usage
  - Monitor CPU usage
  - Alert if resources are constrained

**Acceptance Criteria:**
- System respects Discord rate limits
- LLM calls are rate limited
- Resource usage is monitored

### 5.3 Documentation
**Goal:** Document the system for operators

**Tasks:**
- [ ] Write operator guide
  - How to deploy
  - How to configure
  - How to monitor
  - How to troubleshoot
- [ ] Write runbook
  - Common issues and solutions
  - Emergency procedures
  - Escalation paths
- [ ] Document architecture
  - System components
  - Data flow
  - Key decisions

**Acceptance Criteria:**
- Operator guide is complete
- Runbook covers common scenarios
- Architecture is documented

---

## Success Criteria

The MVP is ready for production when:

1. ✅ Bot responds to @mentions, replies, and questions
2. ✅ Bot maintains conversation context (last 20 messages)
3. ✅ Bot avoids dominating conversations (participation tracking)
4. ✅ System logs are structured and searchable
5. ✅ System metrics are tracked and accessible
6. ✅ Health checks work correctly
7. ✅ System handles errors gracefully
8. ✅ System respects rate limits
9. ✅ Deployment is documented and tested
10. ✅ Core functionality has test coverage

---

## Post-MVP Enhancements

After MVP is deployed and stable, consider these enhancements:

### Short-term (1-2 months)
- **LLM-based Router**: Replace simple router with small LLM for better decisions
- **Topic Summaries**: Implement rolling topic summaries for better context
- **Basic Commands**: Add `/help`, `/status` commands
- **Improved Error Messages**: Better user-facing error messages

### Medium-term (3-6 months)
- **Neo4j Integration**: Add graph database for long-term memory
- **Knowledge Extraction**: Extract and store facts from conversations
- **Tool Framework**: Add web search, link ingestion capabilities
- **Personality System**: Add configurable personality traits

### Long-term (6+ months)
- **Self-Improvement**: Implement StateChart modification system
- **Advanced Observability**: Add Prometheus, Grafana dashboards
- **Privacy Controls**: Implement `/forget-me`, `/spell-invisibility`
- **Multi-Server Support**: Support multiple Discord servers with separate configs

---

## Timeline Summary

| Phase | Duration | Key Deliverables |
|-------|----------|------------------|
| Phase 1 | 2 weeks | Core message processing working |
| Phase 2 | 1 week | Storage and persistence implemented |
| Phase 3 | 1 week | Logging and metrics in place |
| Phase 4 | 1 week | Configuration and deployment ready |
| Phase 5 | 1 week | Production hardening complete |
| **Total** | **5-6 weeks** | **Production-ready MVP** |

---

## Next Steps

1. Review and approve this roadmap
2. Set up project tracking (GitHub Issues/Projects)
3. Begin Phase 1 implementation
4. Schedule weekly check-ins to track progress
5. Adjust timeline based on actual progress


