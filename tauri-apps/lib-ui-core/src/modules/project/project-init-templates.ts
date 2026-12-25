interface HookTemplates {
  [key: string]: string;
}

interface AgentTemplates {
  [key: string]: string;
}

interface CommandTemplates {
  [key: string]: string;
}

export const projectInitTemplates = {
  getRootClaudeMd: (projectName: string): string => `# ${projectName} - Claude Instructions

## Project Overview
Defines the project's core context and rules.

## Core Principles
- **SMPC**: Simplicity is Managed Part Chaos
- **OFAC**: Order is a Feature of Accepted Chaos

## Project Structure
\`\`\`
${projectName}/
├── CLAUDE.md          # This file
├── NIIA.md           # NIIA Terminal integration
├── .claude/          # Claude Code configuration
│   ├── hooks/        # Auto-triggered hooks
│   ├── agents/       # Subagents
│   └── commands/     # Custom commands
└── .niia/            # NIIA intelligence layer
    └── onit/         # Active work tracking
        ├── work/     # Work logs
        ├── agent/    # Research docs
        └── session/  # Terminal tracking
\`\`\`

## Available Commands
- \`/onitnow\`: Current terminal and session info
- \`/recall\`: Optionally load previous work context

## Development Workflow
1. Start terminal → auto-identification (terminal-identifier hook)
2. Do work → real-time tracking (OnIt system)
3. Complete work → suggest documentation (smart-work-complete hook)
4. Switch sessions → restore context (/recall command)

---
*Generated: ${new Date().toISOString()}*
*By: Monolex AI Terminal*
`,

  getNiiaMd: (): string => `# NIIA AI Terminal Integration

## Terminal Configuration
### Agent Naming
- **Prefix**: \`agent-[timestamp]-[hash]\`
- **Display**: User-defined name (e.g., "NIIA Master")
- **Tracking**: OnIt system integration

## Multi-Terminal Workflow
\`\`\`
Session
├── Terminal 1: Main Development
├── Terminal 2: Documentation
├── Terminal 3: Testing
└── Terminal 4: Research
\`\`\`

## NIIA Commands
- \`/onitnow\`: Check current terminal and session work
- \`/recall\`: Smart context restoration

## Development Patterns

### SMPC (Simplicity is Managed Part Chaos)
- Find simplicity within complexity
- Incremental improvement
- Natural flow

### OFAC (Order is a Feature of Accepted Chaos)
- Embrace chaos and discover order
- Flexible structure
- Emergent patterns

## Documentation Strategy
\`\`\`
.niia/onit/
├── work/         # Chronological work logs (01-, 02-, ...)
├── agent/        # Topic-specific research documents
└── session/      # Terminal session info
\`\`\`

---
*NIIA Terminal Integration Guide*
*Powered by OnIt System*
`,

  getNiiaClaudeMd: (): string => `# NIIA - Neural Intelligence Integration Architecture

*"NIIA is On It" - Always tracking, always learning*

## What is NIIA?

NIIA represents the integration layer between human intelligence and AI capabilities.

## Core Philosophy

### NIIA is On It
When you work, NIIA is on it:
- **Tracking** every file operation
- **Learning** from work patterns
- **Organizing** knowledge automatically
- **Connecting** insights across sessions

## Directory Structure

\`\`\`
.niia/
├── CLAUDE.md      # This file - NIIA overview
├── onit/          # Active work tracking (On It)
│   ├── work/      # Numbered work logs
│   ├── agent/     # AI agent research
│   ├── session/   # Terminal sessions
│   └── CLAUDE.md  # OnIt context
└── init/          # Realized reality (In It)
    ├── features/  # Implemented features
    ├── state/     # Current state
    ├── reality/   # System facts
    └── CLAUDE.md  # InIt context
\`\`\`

## Key Commands
- \`/onitnow\` - Current session status
- \`/recall\` - Smart context recovery

---
*NIIA - Where human creativity meets AI capability*
`,

  getOnitClaudeMd: (): string => `# OnIt - Real-Time Work Intelligence

*"NIIA is On It" - Active tracking layer*

## OnIt System Overview

OnIt is NIIA's active tracking system that monitors all work in real-time.

## Directory Structure

\`\`\`
onit/
├── work/          # Chronological work logs (01-, 02-, ...)
├── agent/         # Agent definitions and research
│   └── CLAUDE.md  # Agent-specific context
├── session/       # Terminal session tracking
└── CLAUDE.md      # This file
\`\`\`

## Work Patterns

### work/ - Documentation Flow
- Numbered sequence: 01-TOPIC.md, 02-TOPIC.md...
- Date stamps track when work happened
- Cross-references link related work

### agent/ - Research & Development
- Research topics and deep analysis
- Agent definitions and capabilities
- Pattern discovery and insights

### session/ - Terminal Tracking
- Session markers for identification
- Work mapping to sessions
- Context preservation

## OnIt Database

### Location
\`\`\`bash
$HOME/Library/Application Support/monolex-ai/onit.db
\`\`\`

### Write Cycle
- Detection: ~100ms
- Database write: 1 second intervals
- Query available: Immediate

---
*OnIt - Where work becomes intelligence*
`,

  getInitClaudeMd: (): string => `# InIt - Realized Reality

*"In It" - What actually exists in the project*

## InIt vs OnIt

### OnIt (On It) - Process & Tracking
- Work process and logs
- How it was created
- Chronological record

### InIt (In It) - Result & Reality  
- Implemented artifact
- What exists
- Current state

## Directory Structure

\`\`\`
init/
├── features/      # Implemented features
├── state/         # Current project state
├── reality/       # Actual system reality
└── CLAUDE.md      # This file
\`\`\`

## The InIt Promise

"The truth, the whole truth, and nothing but the implemented truth."

---
*InIt - Where intention becomes implementation*
`,

  getAgentClaudeMd: (): string => `# Agent Research Context

## Active Research
- PROJECT-INIT-AUTOMATION: Project initialization automation
- [Additional research topics]

## Agent Registry
- session-terminal-tracker: Session tracking
- context-scanner: Context scanning
- [Custom agents]

## Experimental Features
- [Experimental features]

---
*Research context for agent development*
`,

  getHooks: (): HookTemplates => ({
    "terminal-identifier.md": `---
name: terminal-identifier
event: SessionStart
enabled: true
description: Automatically identify terminal ID at session start
---

# Terminal Identifier Hook

Automatically identify the terminal at session start.

## Steps
1. Create terminal marker file
2. Read marker file (retry 3 times)
3. Verify terminal_id from OnIt logs
4. Create session context file

## Retry logic
\`\`\`bash
for i in 1 2 3; do
  echo "Attempt $i: Reading marker..."
  cat terminal-marker.txt
done
\`\`\`
`,

    "session-start-with-agent.md": `---
name: session-start-with-agent
event: SessionStart
enabled: true
description: Load previous work context at session start
---

# Session Start with Agent

## Behavior
1. Call the context-scanner agent
2. Check recent files in .niia/dev/readme
3. Show unfinished work
4. Provide work continuity

## Invoked agents
- context-scanner
- session-terminal-tracker (if needed)
`,

    "smart-work-complete.md": `---
name: smart-work-complete
event: UserPromptSubmit
enabled: true
description: Suggest documentation when work completion is detected
---

# Smart Work Complete Hook

## Applying SMPC principles
Detects work completion and naturally suggests documentation.

## Detection patterns
- "done", "fixed", "implemented"
- Multiple files modified
- Tests passed

## Behavior
1. Analyze work type
2. Auto-suggest readme number
3. Provide template
`,
  }),

  getAgents: (): AgentTemplates => ({
    "session-terminal-tracker.md": `---
name: session-terminal-tracker
description: Track and analyze work across all terminals in a session
tools: Bash, Read, Grep, LS, Glob
model: claude-3-5-sonnet-20241022
---

# Session Terminal Tracker Agent

Tracks and analyzes workflow in multi-terminal sessions.

## Key features
1. Terminal identification
2. Session mapping
3. Work file tracking
4. Context reconstruction
5. Generate consolidated reports

## Use cases
- Track multi-terminal work
- Analyze collaboration across terminals
- Visualize workflow
`,

    "context-scanner.md": `---
name: context-scanner
description: Quickly scan recent work in .niia/dev
tools: Glob, LS, Bash, Read
model: claude-3-5-sonnet-20241022
---

# Context Scanner Agent

A lightweight agent that quickly scans recent work.

## Key tasks
1. Find recently modified files
2. Categorize by folder
3. Generate a simple list

## Output format
\`\`\`
[1] readme/33-AGENT-PREFIX.md (2h)
[2] readme/32-ONITNOW.md (3h)
[3] research/PROJECT-INIT (10m)
\`\`\`
`,
  }),

  getCommands: (): CommandTemplates => ({
    "onitnow.md": `---
name: onitnow
pattern: /onitnow
description: Check current terminal and session info and display related work
---

# /onitnow Command

View current terminal information and same-session work in real time.

## Actions
1. Identify terminal (retry logic)
\`\`\`bash
for i in 1 2 3; do
  echo "Attempt $i: Reading marker..."
  cat terminal-check.txt
done
\`\`\`

2. Query OnIt DB
\`\`\`sql
SELECT t.id, t.name 
FROM terminals t
WHERE t.id IN (
  SELECT terminal_id FROM activity_relations 
  WHERE session_id = ?
)
\`\`\`

3. Display work context

## Output example
\`\`\`
🤖 Current Agent: NIIA Master
   ID: agent-1754549093226-shyd2e8l2
   
📊 Session Agents (4):
├── NIIA Master (current)
├── Agent 2
├── Agent 3
└── Agent 4
\`\`\`
`,

    "recall-simplified.md": `---
name: recall-simplified
pattern: /recall
description: Optionally load previous work context
---

# /recall Command

Scan recent work in .niia/dev and optionally load it.

## Behavior
1. Call the context-scanner agent
2. Show the 10 most recent items
3. User selection
4. Load the selected context

## Difference from /resume
- /resume: automatically load 5% of the previous conversation
- /recall: optionally load context
`,
  }),
};

window.projectInitTemplates = projectInitTemplates;

export default projectInitTemplates;
