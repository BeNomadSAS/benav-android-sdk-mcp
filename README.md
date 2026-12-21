# BeNav Android SDK MCP

Gives your AI coding assistant (Claude, Codex, Gemini CLI, Cursor, Copilot and others) the documentation of the
BeNav Android SDK: its API reference and its module guides. The assistant looks the SDK's API up instead of
guessing it.

This version documents the BeNav Android SDK 3.0.0.2-beta: AndroidAuto, Core, ErrorManager, Geocoder, GpsManager, MapServices, Mapping, Navigation, PermissionsManager, Planner, TrafficManager, VehicleManager.

## Download

**https://github.com/BeNomadSAS/benav-android-sdk-mcp/releases**: the release whose version equals the version of the BeNav Android SDK
in your app, under **Assets**:

| File | For |
|---|---|
| `benomad-benav-android-sdk-<version>.mcpb` | Claude Desktop: double-click it |
| `benomad-benav-android-sdk-mcp-<version>.tgz` | every other assistant |
| `SHA256SUMS` | the checksums of both files |

Beta versions of the SDK have pre-releases. Or clone this repository: it holds the newest release. How to install each:
**[INSTALL.md](INSTALL.md)**.

## What is inside

Documentation, and the small program that serves it:

- the public API reference of the SDK modules the package covers: every class, function and property, with its
  signature, its parameters and its documentation, exported from the SDK's published reference;
- the module pages: integration, set-up and samples, in Kotlin;
- the SDK version they describe.

No SDK source code, no native code, no account or customer data, no map data. It works offline: the server makes no
network connection and collects no data.

## Install

| Your assistant | How |
|---|---|
| Claude Desktop | double-click the `.mcpb` |
| Claude Code, in a terminal or in VS Code | the `.tgz`, then one command |
| Cursor, VS Code Copilot, Codex, Gemini CLI, Zed, Devin | the `.tgz`, then a few lines of configuration |
| Any of them, from a clone of this repository | `git clone`, `npm install`, then the same configuration |

Step by step: **[INSTALL.md](INSTALL.md)**. Then ask your assistant:

> How do I initialize the BeNav Android SDK's Core?

## Tools

| Tool | What it returns |
|---|---|
| `benav_sdk_status` | The SDK version documented, its modules and guides, and the rules for using the answers |
| `benav_sdk_get_started` | The integration and initialization steps |
| `benav_sdk_search_docs` | Ranked search over the API reference and the guides |
| `benav_sdk_get_api` | The exact signature and documentation of a class, function or property, and the members of a type |
| `benav_sdk_get_guide` | A module page or guide, whole or one section |

Every tool is read-only.

## MCP protocol

The server speaks MCP 2026-07-28, the current revision, and the 2025 revisions over stdio: the client's first
message picks the revision. It needs Node.js 20 or later.

Limitations:

- stdio only: no HTTP transport.
- No optional MCP features such as Tasks, resources or prompts: only tools.
- The tool list never changes while the server runs.

## Support

**msdk@benomad.com**. Use of this package is governed by [LICENSE.md](LICENSE.md).

Documentation: https://docs.benomad.com/msdk/android/3.0.0.2-beta
