#!/usr/bin/env node
/* Art Construction : serveur MCP en lecture seule (transport stdio). Licence MIT. */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { creerServeur } from './serveur.js';

await creerServeur().connect(new StdioServerTransport());
