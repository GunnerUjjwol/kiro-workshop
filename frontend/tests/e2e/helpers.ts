import { Page } from '@playwright/test';

/**
 * Test helper utilities for E2E tests
 */

export const TEST_USERS = {
  user1: {
    email: 'testuser@example.com',
    password: 'TestPassword123!',
    username: 'testuser',
    displayName: 'Test User'
  },
  user2: {
    email: 'testuser2@example.com',
    password: 'TestPassword123!',
    username: 'testuser2',
    displayName: 'Test User 2'
  }
};

/**
 * Login helper function
 */
export async function login(page: Page, email: string, password: string) {
  await page.goto('/');
  
  // Check if already logged in
  const feedVisible = await page.locator('text=Feed').isVisible().catch(() => false);
  if (feedVisible) {
    return;
  }
  
  // Navigate to login page if not already there
  const loginButton = page.locator('text=Login').first();
  const isVisible = await loginButton.isVisible().catch(() => false);
  if (isVisible) {
    await loginButton.click();
  }
  
  // Fill in credentials
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  
  // Submit login form
  await page.click('button[type="submit"]');
  
  // Wait for navigation to feed
  await page.waitForURL('**/feed', { timeout: 10000 });
}

/**
 * Logout helper function
 */
export async function logout(page: Page) {
  const logoutButton = page.locator('text=Logout').first();
  const isVisible = await logoutButton.isVisible().catch(() => false);
  if (isVisible) {
    await logoutButton.click();
    await page.waitForURL('**/', { timeout: 5000 });
  }
}

/**
 * Create a test post
 */
export async function createPost(page: Page, content: string) {
  await page.goto('/create-post');
  await page.fill('textarea', content);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/feed', { timeout: 10000 });
}

/**
 * Open comment thread on the first post
 */
export async function openFirstCommentThread(page: Page) {
  await page.waitForSelector('.post-card', { timeout: 10000 });
  await page.locator('.comments-button').first().click();
  await page.waitForSelector('.comment-thread', { timeout: 5000 });
}

/**
 * Create a comment in an open thread
 */
export async function createComment(page: Page, text: string) {
  await page.fill('.comment-textarea', text);
  await page.click('.comment-submit-button');
  await page.waitForSelector(`.comment-item:has-text("${text}")`, { timeout: 5000 });
}

/**
 * Get comment count from a post card
 */
export async function getCommentCount(commentsButton: any): Promise<number> {
  const countText = await commentsButton.textContent();
  return parseInt(countText?.match(/\d+/)?.[0] || '0');
}

/**
 * Get like count from a like button
 */
export async function getLikeCount(likeButton: any): Promise<number> {
  const likeText = await likeButton.locator('.like-count').textContent();
  return parseInt(likeText || '0');
}

/**
 * Wait for optimistic UI update
 */
export async function waitForUIUpdate(page: Page, ms: number = 500) {
  await page.waitForTimeout(ms);
}
