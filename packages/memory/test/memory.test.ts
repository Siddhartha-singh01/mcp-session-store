import { runBackendTestSuite } from '@siddharthasingh/mcp-session-store';
import { memory } from '../src/index.js';

runBackendTestSuite('Memory', () => memory());
