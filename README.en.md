# Nexus Mods Reader

[中文](README.md) | English

A local DSH plugin that reads Nexus Mods mod pages through the official API, bypassing the website's Cloudflare challenge so an AI assistant in DSH can inspect mod names, versions, authors, descriptions, file lists, and official preview images.

> This is a local DSH plugin and is not affiliated with Nexus Mods.

## AI disclosure

The code, documentation, and tests in this project were produced with AI assistance under maintainer direction. All content was reviewed and edited by a human. AI is used only as a development aid; it does not participate in runtime data collection, uploads, or account operations.

## Features

- Accepts a full mod URL, or a game domain plus a numeric Mod ID
- Returns name, version, author, uploader, category, status, endorsements, creation/update timestamps, summary, and the full BBCode description
- Optionally returns the file list (file name, version, category, size, upload time)
- Optionally attaches the official main preview image
- Puts the mod page link at the beginning of every result
- Suggests checking the comments section when the description is short or lacks installation instructions
- Maps common game abbreviations, for example `ff7re` → `finalfantasy7remake`
- Stores the API key with Windows DPAPI and never returns it to the model

## Requirements

- DSH (DeepSeek Harness)
- Windows (the API key store depends on Windows DPAPI)
- A Nexus Mods account and a personal API key

## Compatibility

This project targets the current DSH Web / Desktop profile and works through a standard Cordis bundle and client slot. Interfaces can differ between DSH versions; if the plugin fails to load, check that the DSH and plugin versions match.

## Installation

1. Install or enable the plugin from the DSH **Plugins** page.
2. For local development, link this directory into the current profile's `node_modules` and add the package name to `dsh.profile.bundles`.
3. Refresh the DSH Web page after installing or updating; restart DSH if necessary.

## Configure the API key

1. Sign in to Nexus Mods and generate a personal API key in the account settings.
2. Enter the key in the plugin's configuration section and click **Save encrypted**.
3. After saving, only a fingerprint is shown; the original key is never displayed.

The API key is encrypted with Windows DPAPI (current-user scope) and stored in a plugin data file under the DSH home directory. Only the ciphertext is kept. The key is never written to `cordis.patch.yml`, workspace files, or logs, and is never returned to the model.

## Usage

Tool name: `nexus_mod`

Full URL:

```json
{ "url": "https://www.nexusmods.com/<game>/mods/<modId>" }
```

Game domain plus Mod ID:

```json
{ "game": "<game-domain>", "modId": 123, "includeFiles": true }
```

| Parameter | Description |
|---|---|
| `url` | Full mod page URL in the form `https://www.nexusmods.com/<game>/mods/<modId>` |
| `game` | Nexus game domain, for example `finalfantasy7remake`, `finalfantasy7rebirth`, or `skyrimspecialedition` |
| `modId` | Numeric Mod ID: the number after `/mods/` in the URL |
| `includeFiles` | Return the file list; default `false` |
| `includeDescription` | Return the full BBCode description; default `true` |
| `includePreview` | Allow the preview image; default `true`, but the plugin setting must also be enabled |

Common abbreviations are normalized automatically, for example:

- `ff7re` / `ff7 remake` / `最终幻想7重制版` → `finalfantasy7remake`
- `ff7 rebirth` → `finalfantasy7rebirth`
- `skyrim se` → `skyrimspecialedition`

## Preview images

The **Preview** switch in the plugin settings controls preview output; it is off by default.

- When enabled, only the official main image (`picture_url`) is attached
- The official Nexus API has no gallery endpoint, so multiple preview images are not available
- Preview images add model context size and network traffic
- Pass `includePreview=false` to skip the preview for one call
- The tool result also includes a local Markdown reference so the image can be embedded in the final reply

## Security and privacy

- The plugin itself contains no account, key, or personal information
- The API key is stored only as DPAPI ciphertext; neither the page nor the model sees the plaintext
- The plugin never writes the key to configuration files, the workspace, or logs
- Preview images are downloaded only from official Nexus image URLs

## Limitations

- Requires a Nexus Mods account and personal API key; the API is rate-limited and returns HTTP 429 under heavy use
- Reads only public mod metadata, file lists, and the official main image; it does not download mod files, read comments, or browse image galleries
- The official API exposes only one main image per mod, with no gallery endpoint
- Encrypted storage depends on Windows DPAPI; if the environment does not support it, the plugin refuses to save the key instead of falling back to plaintext
- Removed, hidden, or unpublished mods return an unavailable status

## License

This project is licensed under the [MIT License](LICENSE).

## Development

- Repository: <https://github.com/zth211/dsh-nexus-reader>
- Version: `1.3.0`
- Main files:
  - `index.js`: host-side tool, API key storage, and Nexus API calls
  - `client.js`: plugin settings page and the `nexus_mod` tool view
  - `cordis.patch.yml`: DSH plugin entry
  - `locale/`: plugin page strings

Sync changes:

```powershell
git add .
git commit -m "Describe this change"
git push
```
