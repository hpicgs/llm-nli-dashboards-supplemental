import { chromium } from 'playwright';
import { z } from 'zod';
import { itemInterface } from '../shared/item.js';

export const { prepareItem, answerItem } = itemInterface(import.meta.url, {
  integration: 'lumos', chromium, z, vite: () => import('vite'),
});
