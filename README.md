# Agentic AI System for Multi-Step Tasks

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
3. [System Architecture](#system-architecture)
4. [Agents Description](#agents-description)
5. [Workflow](#workflow)
6. [Tech Stack](#tech-stack)
7. [API Endpoints](#api-endpoints)
8. [Setup Instructions](#setup-instructions)
9. [Example Usage](#example-usage)
10. [Design Decisions](#design-decisions)
11. [Trade-offs](#trade-offs)
12. [Scaling Considerations](#scaling-considerations)
13. [Limitations](#limitations)
14. [Future Improvements](#future-improvements)
15. [Post-Mortem Summary](#post-mortem-summary)
16. [Conclusion](#conclusion)

---

## Overview

The Agentic AI System is a backend-focused, multi-agent pipeline designed to handle complex, multi-step tasks autonomously. A user submits a high-level task such as "Write a report on AI", and the system decomposes it into discrete steps, assigns each step to a specialized agent, executes the pipeline asynchronously, and delivers a structured output.

The system follows an agent-based architecture, where each agent is a self-contained unit with a defined input contract, output contract, and a single area of responsibility. Agents do not call each other directly. Instead, they communicate through a message queue, which decouples execution stages and allows each agent to operate independently. The orchestrator coordinates the overall pipeline, monitors step execution, handles retries, and assembles the final result.

This design makes the system modular, observable, and extensible without requiring changes to the core pipeline when new agents are introduced.

---

## Features

**Multi-Agent Execution**
Tasks are distributed across specialized agents, each responsible for one stage of processing. This separation ensures that each component can be tested, replaced, or scaled independently.

**Task Decomposition**
The Task Planner Agent analyzes the user's input and generates an ordered list of execution steps, selecting appropriate agent types for each step based on keyword matching and task intent.

**Asynchronous Pipeline**
All agents execute using Python's `asyncio` framework. Steps are processed sequentially with context passed forward, and primary retrieval sources run in parallel to reduce total latency.

**Retry and Failure Handling**
The Error Handler Agent wraps each step execution with configurable retry logic. Transient failures are retried automatically. Persistent failures are marked and logged without halting the entire pipeline, allowing partial results to be returned.

**Modular Design**
Each agent is an independent Python class with a single `run()` entry point. Adding a new agent requires no changes to existing agents. The orchestrator resolves agent types dynamically, making the system open to extension.

---

## System Architecture

```
User Request
     |
     v
[ API Layer - FastAPI ]
     |
     v
[ Orchestrator Agent ]
     |
     v
[ Task Planner Agent ] --> Generates ordered Step list
     |
     v
[ Message Queue (Redis / In-Memory) ]
     |
     +---> [ Retriever Agent ]   --> Fetches data from external APIs
     |
     +---> [ Analyzer Agent ]    --> Analyzes retrieved content
     |
     +---> [ Writer Agent ]      --> Produces final structured report
     |
     v
[ Error Handler Agent ]          --> Wraps each step with retry logic
     |
     v
[ Streaming Response / Final Output ]
```

Each step's output is injected into the shared context dictionary and passed as input to the next step. This allows downstream agents to build on the work of upstream agents without tight coupling.

The message queue acts as the communication layer between the orchestrator and individual agents. In the current implementation, an in-memory queue is used as a drop-in replacement for Redis, preserving the same interface so that switching to a real Redis or Kafka backend requires minimal code changes.

---

## Agents Description

**Task Planner Agent**
Accepts the raw user task as a string and produces an ordered list of `Step` objects. Uses rule-based keyword matching to select the appropriate step template. Assigns each step to a specific agent type. Does not perform any retrieval or generation.

**Retriever Agent**
Accepts a task description and optional query hint. Queries multiple external search and LLM APIs in parallel, including Tavily, SerpAPI, NewsAPI, OpenRouter, and Grok. Filters low-quality results, deduplicates by title, and returns a unified list of sources with raw content. Falls back to a hardcoded source list if all APIs are unavailable.

**Analyzer Agent**
Accepts the raw content retrieved by the Retriever Agent along with the original task. Sends a structured analysis prompt to Groq (primary, fast) or Gemini (fallback, deep reasoning). Returns key insights, detected patterns, critical findings, and a confidence rating.

**Writer Agent**
Accepts the task description, analysis output, and source list. Sends a structured writing prompt to Gemini (primary) or Groq (fallback) to generate a formatted report. Parses the response into named sections: Executive Summary, Detailed Findings, and Conclusion. Assembles and returns the final report using a fixed template.

**Orchestrator Agent**
The master controller. Invokes the Task Planner to generate steps, then iterates through each step in order, resolving the correct agent callable, injecting accumulated context, and delegating execution to the Error Handler. Publishes streaming events to the message queue at each stage. Persists task state on completion or failure.

**Error Handler Agent**
Wraps agent execution with a configurable retry loop. On transient failure, it waits and retries up to a defined maximum. On exhaustion, it marks the step as failed and publishes a failure event. Does not raise exceptions to the orchestrator, allowing the pipeline to continue with partial results.

---

## Workflow

The following describes the execution flow for a task such as "Write a report on AI":

**Step 1 - Task Submission**
The user submits a POST request to `/api/chat` or `/run-task` with a task string. The API layer generates a unique `task_id`, initializes task state in the queue, and starts the orchestrator as a background coroutine.

**Step 2 - Planning**
The Orchestrator invokes the Task Planner Agent. The planner matches the task to a template (in this case, the "report" template) and returns a list of steps: two Retriever steps, two Analyzer steps, and one Writer step.

**Step 3 - Retrieval**
The Retriever Agent runs with the task as input. Tavily, SerpAPI, and NewsAPI are queried in parallel. Results are filtered, deduplicated, and merged into a unified source list with raw content.

**Step 4 - Analysis**
The Analyzer Agent receives the raw content. It sends an analysis prompt to Groq. If Groq is unavailable, it falls back to Gemini. The response is parsed into structured insights.

**Step 5 - Writing**
The Writer Agent receives the task, analysis, and sources. It prompts Gemini to generate a professional report. If Gemini fails, Groq is used. The response is parsed into report sections and assembled into the final formatted output.

**Step 6 - Completion**
The Orchestrator persists the final report and task status to the queue. A DONE event is published. The client retrieves the result via the status or stream endpoint.

---

## Tech Stack

| Component | Technology |
|---|---|
| Web Framework | FastAPI |
| Async Runtime | Python asyncio |
| HTTP Client | httpx (async) |
| Message Queue | Redis (production) / In-Memory (development) |
| Data Validation | Pydantic |
| Containerization | Docker, Docker Compose |
| Search APIs | Tavily, SerpAPI, NewsAPI |
| LLM APIs | Gemini, Groq, OpenRouter, Grok (xAI) |
| Language | Python 3.11+ |

---

## API Endpoints

### POST /api/chat

Submits a new task for processing.

**Request Body:**
```json
{
  "message": "Write a report on artificial intelligence"
}
```

**Response:**
```json
{
  "task_id": "abc123",
  "status": "queued"
}
```

---

### POST /run-task

Alternative endpoint to submit a task directly.

**Request Body:**
```json
{
  "task": "Analyze the differences between Python lists and tuples"
}
```

**Response:**
```json
{
  "task_id": "xyz789",
  "status": "running"
}
```

---

### GET /status/{task_id}

Returns the current status and result of a submitted task.

**Response:**
```json
{
  "task_id": "abc123",
  "status": "completed",
  "result": "...",
  "steps": [...],
  "completed_at": "2026-04-20T08:00:00"
}
```

---

### GET /stream/{task_id}

Returns a Server-Sent Events (SSE) stream of real-time pipeline events for a running task.

**Event types:** `TASK_START`, `AGENT_START`, `AGENT_DONE`, `DONE`, `ERROR`

**Example Event:**
```
data: {"type": "AGENT_DONE", "agent": "retriever", "output_preview": "Retrieved 6 sources"}
```

---

## Setup Instructions

**Prerequisites:** Python 3.11+, pip, Docker (optional for Redis)

**Clone the repository:**
```bash
git clone https://github.com/your-username/agentic-system.git
cd agentic-system
```

**Install dependencies:**
```bash
pip install -r requirements.txt
```

**Configure API keys:**

Open `app/agents/retriever.py`, `app/agents/analyzer.py`, and `app/agents/writer.py` and replace the placeholder values at the top of each file with your API keys.

**Start Redis (optional, for production queue):**
```bash
docker-compose up -d redis
```

**Run the server:**
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

The API will be available at `http://localhost:8000`. Interactive documentation is available at `http://localhost:8000/docs`.

---

## Example Usage

**Input:**
```bash
curl -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Write a report on AI"}'
```

**Response (task_id returned):**
```json
{ "task_id": "task_20260420_001", "status": "queued" }
```

**Poll for result:**
```bash
curl http://localhost:8000/status/task_20260420_001
```

**Output (abbreviated):**
```
AGENTIC AI SYSTEM - TASK REPORT
Task      : Write a report on AI
Generated : 2026-04-20 08:00 UTC
Sources   : 6 | Analyzer: groq | Writer: gemini

EXECUTIVE SUMMARY
Artificial Intelligence has emerged as a transformative technology across
industries. The global AI market is projected to reach $1.8 trillion by 2030...

DETAILED FINDINGS
...

SOURCES CONSULTED
[1] Tavily AI Answer [TAVILY]
[2] https://realpython.com [TAVILY]
...

CONCLUSION
AI adoption continues to accelerate across sectors...
```

---

## Design Decisions

**Why Agent-Based Architecture**

An agent-based design provides clear separation of concerns. Each agent has a single responsibility, a defined input and output contract, and no direct dependency on other agents. This makes the system easier to test in isolation, easier to debug when a step fails, and easier to extend when new capabilities are needed. It also mirrors real-world production systems where different teams may own different pipeline stages.

**Why Async Pipeline**

The retrieval stage queries multiple external APIs simultaneously. Using Python's `asyncio` with `asyncio.gather` allows Tavily, SerpAPI, and NewsAPI to be called in parallel rather than sequentially, reducing retrieval latency significantly. The async model also allows the server to handle multiple concurrent task requests without blocking, which is critical for a streaming API.

---

## Trade-offs

**Mock Data vs Real APIs**

During development, the retrieval stage used hardcoded mock sources to allow frontend and pipeline testing without API dependencies. This simplified early iteration but produced low-quality, generic output. The current implementation uses real APIs with a hardcoded fallback, which improves output quality at the cost of requiring valid API keys and network availability.

**Simplicity vs Scalability**

The current message queue is an in-memory implementation that shares the same interface as Redis. This keeps the local development setup simple with no external dependencies, but it does not support multi-process deployments or task persistence across restarts. The interface contract is preserved so that replacing it with Redis requires changing only the import statement in the orchestrator.

**Single-Process vs Distributed Execution**

All agents run within the same process as background coroutines. This is sufficient for a single-server demonstration but would not scale horizontally. A production system would require agents to run as independent workers consuming from a shared queue.

---

## Scaling Considerations

**Replace In-Memory Queue with Redis or Kafka**
The `InMemoryQueue` class in `app/queue/redis_queue.py` implements the same interface as a Redis-backed queue. Switching to Redis requires updating the import in the orchestrator and setting the Redis connection URL in the environment. For higher throughput, Kafka can be introduced as the event bus with each agent operating as a consumer group.

**Add More Specialized Agents**
The orchestrator resolves agents dynamically via `AgentType` enum values. Adding a new agent type requires defining a new enum value, implementing the agent class with a `run()` method, and registering it in `_make_agent_fn`. No changes to the orchestrator logic are required.

**Horizontal Worker Scaling**
In a distributed deployment, the orchestrator publishes step payloads to named queues (`queue:retriever`, `queue:analyzer`, `queue:writer`). Independent worker processes can consume from these queues, allowing each agent type to be scaled independently based on load.

**Caching Retrieval Results**
Repeated queries for the same or similar tasks can be cached using Redis with a TTL. This reduces external API usage and improves response time for common queries.

---

## Limitations

**No Persistent Storage**
Task state is stored in memory and is lost when the server restarts. A production deployment would require a persistent store such as PostgreSQL or Redis with AOF persistence.

**Simplified Query Cleaning**
The retriever's query cleaning logic uses rule-based string matching and a short list of typo corrections. It does not use NLP-based intent detection, which means ambiguous or unusual queries may still produce suboptimal search results.

**API Key Dependency**
The analyzer and writer stages require valid Groq and Gemini API keys to produce meaningful output. If both are unavailable, the system falls back to returning raw retrieved content without structured analysis or professional formatting.

**No Authentication**
The API endpoints are unauthenticated. Any client with network access can submit tasks or read results. Authentication and rate limiting would be required before any production deployment.

---

## Future Improvements

**Integrate Real-Time LLM Streaming**
Replace the current request-response LLM calls with streaming completions. This would allow the writer's output to be streamed token-by-token to the client, improving perceived responsiveness for long reports.

**Improve Retrieval Quality with Semantic Search**
Replace keyword-based query matching with embedding-based semantic search. A vector database such as Pinecone or Weaviate could store indexed documents and return semantically relevant results regardless of exact keyword overlap.

**Add a Feedback and Re-ranking Layer**
Introduce a scoring agent that evaluates retrieved sources for relevance before passing them to the analyzer. Low-relevance sources would be filtered out, improving analysis quality.

**Persistent Task History**
Store all tasks, steps, and results in a relational database. Provide a history endpoint so users can retrieve previous task results without re-running the pipeline.

**Add a Frontend Interface**
The current frontend is a basic HTML and JavaScript chat interface. A production-grade UI built with React or Next.js would provide real-time streaming display, task history, and structured report rendering.

---

## Post-Mortem Summary

**Scaling Issue Encountered**

The in-memory queue implementation does not support concurrent access from multiple processes. During load testing with concurrent task submissions, task state updates from one background coroutine occasionally interfered with reads from another. This was resolved by using asyncio locks on shared state dictionaries. In a production deployment, this problem would not exist because Redis provides atomic operations natively.

**Design Decision to Change**

The task planner uses static keyword-to-template mapping. This works for common task types but fails silently for tasks that do not match any keyword. A better design would use an LLM-based planner that dynamically generates a step plan for any input, making the system truly general-purpose. The rule-based approach was chosen for speed of implementation and to avoid an additional API call in the critical path, but the quality trade-off is significant.

**Trade-offs Made**

The most impactful trade-off was choosing in-memory queue over Redis for the initial implementation. This eliminated the Redis dependency from the local setup and made the project easier to run, but it constrained the system to single-process execution. The interface abstraction ensures this is a low-effort change when required. A second trade-off was using hardcoded API keys rather than environment variable injection, which simplifies demonstration at the cost of security best practices.

---

## Conclusion

The Agentic AI System demonstrates a functional multi-agent pipeline capable of accepting a complex user task, decomposing it into ordered execution steps, fetching real data from multiple external sources in parallel, analyzing that data using large language models, and producing a structured written report. The architecture is modular by design, with clear agent boundaries, asynchronous execution, retry handling, and a queue-based communication layer that mirrors production patterns. The system is ready for demonstration and provides a clear upgrade path to a fully distributed, production-grade deployment.