import type { Page } from '@playwright/test';

/** Opens one group of the settings. */
export const group = (page: Page, name: string) => page.locator('.group', { hasText: name }).click();
