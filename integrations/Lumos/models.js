import { parse } from 'yaml';
import { z } from 'zod';
import { serveModels as mount } from '../shared/models.js';

export const serveModels = server => mount(server, { parse, z, file: new URL('./models.yaml', import.meta.url) });
