# Nexus Mods Reader v1.3.3

[中文](README.md) | English

Queries Nexus Mods mod pages through the official API, bypassing the website's Cloudflare challenge so an AI assistant in DSH can read mod names, versions, authors, descriptions, file lists, and official preview images.

> **Read-only.** The plugin only reads public mod information. It does not download mod files and is not a replacement for the Nexus Mods client or mod managers such as Vortex.
>
> **Restart DSH after the first install.** Refreshing the page is not enough: the API key and the **Preview** switch only work after a restart.
>
> This is a local DSH plugin and is not affiliated with Nexus Mods.

## AI disclosure

The code, documentation, and tests in this project were produced with AI assistance under maintainer direction. All content was reviewed and edited by a human. AI is used only as a development aid; it does not participate in runtime data collection, uploads, or account operations.

## Requirements

- DSH (DeepSeek Harness)
- Windows (the API key store depends on Windows DPAPI)
- A Nexus Mods account and a personal API key

## Installation

**First install**

Pick any one of these:

**Option 1: DSH Plugins page**

Search for `dsh-nexus-reader` on the DSH **Plugins** page, then install or enable it.

**Option 2: npm**

```powershell
npm install dsh-nexus-reader
```

**Option 3: let an AI assistant install it**

Send this line to the assistant in DSH:

> Install the DSH plugin at https://github.com/zth211/dsh-nexus-reader into the current profile: clone the repository to a local directory, then point plugin_manager's install_bundle at that directory and tell me when I need to restart DSH.

The assistant clones the repository, installs it, and reminds you to restart.

**Restart DSH after installing.** Without the restart the API key does not take effect and the **Preview** switch cannot be toggled.

**Updating the plugin**: restart once more so the new code is loaded.

## Configure the API key

1. Generate a personal API key at <https://www.nexusmods.com/settings/api-keys>.
2. Enter the key in the plugin's configuration section and click **Save encrypted** (on a first install, restart DSH first).
3. After saving, only a fingerprint is shown; the original key is never displayed.

The API key is encrypted with Windows DPAPI (current-user scope) and stored in a plugin data file under the DSH home directory. Only the ciphertext is kept; the key is never written to configuration files, the workspace, or logs, and is never returned to the model.

## Usage

Tool name: `nexus_mod`. Accepts a full URL or a game domain plus Mod ID.

```json
{ "url": "https://www.nexusmods.com/<game>/mods/<modId>" }
```

```json
{ "game": "<game-domain>", "modId": 123 }
```

| Parameter | Description |
|---|---|
| `url` | Full mod page URL |
| `game` | Nexus game domain, e.g. `skyrimspecialedition`, `finalfantasy7remake` |
| `modId` | The number after `/mods/` |
| `includeFiles` | Return the file list; default `false` |
| `includeDescription` | Return the full BBCode description; default `true` |
| `includePreview` | Allow the preview image; default `true`, and the plugin setting must also be enabled |

Common abbreviations are normalized automatically, e.g. `ff7re` → `finalfantasy7remake`, `skyrim se` → `skyrimspecialedition`.

## Features

- Returns name, version, author, uploader, category, status, endorsements, timestamps, summary, and the full description
- Optionally returns the file list (file name, version, category, size, upload time)
- Optionally attaches the official main image, controlled by the **Preview** switch in the settings and off by default
- Puts the mod page link at the beginning of every result
- Suggests checking the comments section when the description is short or lacks installation instructions
- Stores the API key with Windows DPAPI and never returns it to the model

## Limitations

- **Read-only: it does not download mod files**, and does not read comments or image galleries
- The official API exposes only one main image per mod, with no gallery endpoint
- The API is rate-limited and returns HTTP 429 under heavy use
- Encrypted storage depends on Windows DPAPI; if unsupported, the plugin refuses to save the key instead of falling back to plaintext
- Removed, hidden, or unpublished mods return an unavailable status

## Security and privacy

- The plugin itself contains no account, key, or personal information
- The API key is stored only as DPAPI ciphertext; neither the page nor the model sees the plaintext
- Preview images are downloaded only from official Nexus image URLs

## License

This project is licensed under the [MIT License](LICENSE).

## Development

- Repository: <https://github.com/zth211/dsh-nexus-reader>
- Version: `1.3.3`
- Main files: `index.js` (host-side tool and API calls), `client.js` (settings page and tool view), `cordis.patch.yml` (plugin entry), `locale/` (page strings)

```powershell
git add .
git commit -m "Describe this change"
git push
```
