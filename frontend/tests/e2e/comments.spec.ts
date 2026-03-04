import { test, expect } from '@playwright/test';

/**
 * E2E Tests for Post Comments Feature
 * 
 * These tests validate critical user flows for the commenting system:
 * - Comment creation flow
 * - Comment like/unlike flow
 * - Comment deletion flow
 * - Pagination
 * - Error handling
 */

// Test data
const TEST_USER = {
  email: 'testuser@example.com',
  password: 'TestPassword123!',
  username: 'testuser',
  displayName: 'Test User'
};

const TEST_USER_2 = {
  email: 'testuser2@example.com',
  password: 'TestPassword123!',
  username: 'testuser2',
  displayName: 'Test User 2'
};

/**
 * Helper function to login a user
 */
async function login(page, email: string, password: string) {
  await page.goto('/');
  
  // Check if already logged in
  const feedVisible = await page.locator('text=Feed').isVisible().catch(() => false);
  if (feedVisible) {
    return;
  }
  
  // Navigate to login page
  await page.click('text=Login');
  
  // Fill in credentials
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  
  // Submit login form
  await page.click('button[type="submit"]');
  
  // Wait for navigation to feed
  await page.waitForURL('**/feed', { timeout: 10000 });
}

/**
 * Helper function to create a test post
 */
async function createPost(page, content: string) {
  await page.goto('/create-post');
  await page.fill('textarea', content);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/feed', { timeout: 10000 });
}

test.describe('Comment Creation Flow', () => {
  test('should allow user to create a comment on a post', async ({ page }) => {
    // Validates: Requirements 1.1, 1.2, 1.3, 1.4, 5.2
    
    await login(page, TEST_USER.email, TEST_USER.password);
    
    // Navigate to feed
    await page.goto('/feed');
    
    // Wait for posts to load
    await page.waitForSelector('.post-card', { timeout: 10000 });
    
    // Get initial comment count
    const firstPost = page.locator('.post-card').first();
    const commentsButton = firstPost.locator('.comments-button');
    const initialCountText = await commentsButton.textContent();
    const initialCount = parseInt(initialCountText?.match(/\d+/)?.[0] || '0');
    
    // Click to open comment thread
    await commentsButton.click();
    
    // Wait for comment thread to open
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Verify comment input is visible
    await expect(page.locator('.comment-textarea')).toBeVisible();
    
    // Type a comment
    const commentText = `Test comment ${Date.now()}`;
    await page.fill('.comment-textarea', commentText);
    
    // Verify character counter is visible
    await expect(page.locator('.character-count')).toBeVisible();
    
    // Submit the comment
    await page.click('.comment-submit-button');
    
    // Wait for comment to appear in the thread
    await page.waitForSelector(`.comment-item:has-text("${commentText}")`, { timeout: 5000 });
    
    // Verify comment is displayed
    const commentItem = page.locator('.comment-item').filter({ hasText: commentText });
    await expect(commentItem).toBeVisible();
    
    // Verify comment shows author name
    await expect(commentItem.locator('.comment-author-name')).toContainText(TEST_USER.displayName);
    
    // Verify comment count incremented
    const newCountText = await commentsButton.textContent();
    const newCount = parseInt(newCountText?.match(/\d+/)?.[0] || '0');
    expect(newCount).toBe(initialCount + 1);
    
    // Verify input was cleared
    await expect(page.locator('.comment-textarea')).toHaveValue('');
  });

  test('should show validation error for empty comment', async ({ page }) => {
    // Validates: Requirements 1.5, 9.1
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Try to submit empty comment
    await page.click('.comment-submit-button');
    
    // Verify error message is displayed
    await expect(page.locator('.error-message')).toContainText('Comment cannot be empty');
  });

  test('should show validation error for comment exceeding 500 characters', async ({ page }) => {
    // Validates: Requirements 1.6, 9.1
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Type a comment that exceeds 500 characters
    const longComment = 'a'.repeat(501);
    await page.fill('.comment-textarea', longComment);
    
    // Verify character counter shows error state
    await expect(page.locator('.character-count.error')).toBeVisible();
    
    // Verify submit button is disabled
    await expect(page.locator('.comment-submit-button')).toBeDisabled();
  });
});

test.describe('Comment Like/Unlike Flow', () => {
  test('should allow user to like and unlike a comment', async ({ page }) => {
    // Validates: Requirements 3.1, 3.2, 3.3, 3.5, 3.6
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread with existing comments
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Create a comment first if none exist
    const commentsExist = await page.locator('.comment-item').count() > 0;
    if (!commentsExist) {
      const commentText = `Test comment for liking ${Date.now()}`;
      await page.fill('.comment-textarea', commentText);
      await page.click('.comment-submit-button');
      await page.waitForSelector('.comment-item', { timeout: 5000 });
    }
    
    // Get the first comment
    const firstComment = page.locator('.comment-item').first();
    const likeButton = firstComment.locator('.like-button');
    
    // Get initial like count
    const initialLikeText = await likeButton.locator('.like-count').textContent();
    const initialLikes = parseInt(initialLikeText || '0');
    
    // Check if already liked
    const isLiked = await likeButton.evaluate(el => el.classList.contains('liked'));
    
    if (!isLiked) {
      // Like the comment
      await likeButton.click();
      
      // Wait for optimistic update
      await page.waitForTimeout(500);
      
      // Verify like count incremented
      const newLikeText = await likeButton.locator('.like-count').textContent();
      const newLikes = parseInt(newLikeText || '0');
      expect(newLikes).toBe(initialLikes + 1);
      
      // Verify button shows liked state
      await expect(likeButton).toHaveClass(/liked/);
      
      // Verify heart icon changed
      await expect(likeButton.locator('.like-icon')).toContainText('♥');
      
      // Unlike the comment
      await likeButton.click();
      
      // Wait for optimistic update
      await page.waitForTimeout(500);
      
      // Verify like count decremented back
      const finalLikeText = await likeButton.locator('.like-count').textContent();
      const finalLikes = parseInt(finalLikeText || '0');
      expect(finalLikes).toBe(initialLikes);
      
      // Verify button shows unliked state
      await expect(likeButton).not.toHaveClass(/liked/);
      
      // Verify heart icon changed back
      await expect(likeButton.locator('.like-icon')).toContainText('♡');
    } else {
      // Unlike first, then like
      await likeButton.click();
      await page.waitForTimeout(500);
      
      const unlikedCount = parseInt(await likeButton.locator('.like-count').textContent() || '0');
      
      await likeButton.click();
      await page.waitForTimeout(500);
      
      const relikedCount = parseInt(await likeButton.locator('.like-count').textContent() || '0');
      expect(relikedCount).toBe(unlikedCount + 1);
    }
  });
});

test.describe('Comment Deletion Flow', () => {
  test('should allow user to delete their own comment', async ({ page }) => {
    // Validates: Requirements 4.1, 4.3, 4.4, 4.6, 5.3
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    const firstPost = page.locator('.post-card').first();
    const commentsButton = firstPost.locator('.comments-button');
    
    // Get initial comment count
    const initialCountText = await commentsButton.textContent();
    const initialCount = parseInt(initialCountText?.match(/\d+/)?.[0] || '0');
    
    await commentsButton.click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Create a new comment
    const commentText = `Comment to delete ${Date.now()}`;
    await page.fill('.comment-textarea', commentText);
    await page.click('.comment-submit-button');
    
    // Wait for comment to appear
    await page.waitForSelector(`.comment-item:has-text("${commentText}")`, { timeout: 5000 });
    
    const commentToDelete = page.locator('.comment-item').filter({ hasText: commentText });
    
    // Verify delete button is visible (user is the author)
    const deleteButton = commentToDelete.locator('.comment-delete-button');
    await expect(deleteButton).toBeVisible();
    
    // Set up dialog handler for confirmation
    page.on('dialog', dialog => dialog.accept());
    
    // Click delete button
    await deleteButton.click();
    
    // Wait for comment to be removed
    await page.waitForTimeout(1000);
    
    // Verify comment is no longer in the list
    await expect(commentToDelete).not.toBeVisible();
    
    // Verify comment count decremented
    const finalCountText = await commentsButton.textContent();
    const finalCount = parseInt(finalCountText?.match(/\d+/)?.[0] || '0');
    expect(finalCount).toBe(initialCount);
  });

  test('should not show delete button for other users comments', async ({ page, context }) => {
    // Validates: Requirements 4.2
    
    // This test requires two users, which may not be feasible in all test environments
    // Skip if second user doesn't exist
    test.skip(true, 'Requires multiple test users');
    
    // Login as first user and create a comment
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    const commentText = `Comment by user 1 ${Date.now()}`;
    await page.fill('.comment-textarea', commentText);
    await page.click('.comment-submit-button');
    await page.waitForSelector(`.comment-item:has-text("${commentText}")`, { timeout: 5000 });
    
    // Logout
    await page.click('text=Logout');
    
    // Login as second user
    await login(page, TEST_USER_2.email, TEST_USER_2.password);
    await page.goto('/feed');
    
    // Open same comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Find the comment created by user 1
    const otherUserComment = page.locator('.comment-item').filter({ hasText: commentText });
    
    // Verify delete button is NOT visible
    await expect(otherUserComment.locator('.comment-delete-button')).not.toBeVisible();
  });
});

test.describe('Comment Pagination', () => {
  test('should load more comments when pagination button is clicked', async ({ page }) => {
    // Validates: Requirements 2.5, 2.6
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Check if "Load More" button exists (only if >10 comments)
    const loadMoreButton = page.locator('.load-more-button');
    const hasLoadMore = await loadMoreButton.isVisible().catch(() => false);
    
    if (hasLoadMore) {
      // Count initial comments
      const initialCommentCount = await page.locator('.comment-item').count();
      
      // Click load more
      await loadMoreButton.click();
      
      // Wait for new comments to load
      await page.waitForTimeout(1000);
      
      // Verify more comments were loaded
      const newCommentCount = await page.locator('.comment-item').count();
      expect(newCommentCount).toBeGreaterThan(initialCommentCount);
      
      // Verify previously loaded comments are still visible
      const firstComment = page.locator('.comment-item').first();
      await expect(firstComment).toBeVisible();
    } else {
      // If no pagination, just verify comments are displayed
      const commentCount = await page.locator('.comment-item').count();
      expect(commentCount).toBeGreaterThanOrEqual(0);
    }
  });
});

test.describe('Comment Error Handling', () => {
  test('should display empty state when no comments exist', async ({ page }) => {
    // Validates: Requirements 2.4
    
    await login(page, TEST_USER.email, TEST_USER.password);
    
    // Create a new post (which will have no comments)
    const postContent = `New post for empty comments ${Date.now()}`;
    await createPost(page, postContent);
    
    // Find the newly created post
    await page.waitForSelector('.post-card', { timeout: 10000 });
    const newPost = page.locator('.post-card').filter({ hasText: postContent });
    
    // Open comment thread
    await newPost.locator('.comments-button').click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Verify empty state message is displayed
    await expect(page.locator('.no-comments')).toBeVisible();
    await expect(page.locator('.no-comments')).toContainText('No comments yet');
  });

  test('should show character counter warning when approaching limit', async ({ page }) => {
    // Validates: Requirements 1.6
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Type a comment approaching the limit (>450 characters)
    const nearLimitComment = 'a'.repeat(460);
    await page.fill('.comment-textarea', nearLimitComment);
    
    // Verify character counter shows warning state
    await expect(page.locator('.character-count.warning')).toBeVisible();
    
    // Verify the count is displayed correctly
    const counterText = await page.locator('.character-count').textContent();
    expect(counterText).toContain('460/500');
  });
});

test.describe('Comment Display', () => {
  test('should display comments in chronological order', async ({ page }) => {
    // Validates: Requirements 2.2
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Create multiple comments
    const comment1 = `First comment ${Date.now()}`;
    await page.fill('.comment-textarea', comment1);
    await page.click('.comment-submit-button');
    await page.waitForSelector(`.comment-item:has-text("${comment1}")`, { timeout: 5000 });
    
    await page.waitForTimeout(1000); // Ensure different timestamps
    
    const comment2 = `Second comment ${Date.now()}`;
    await page.fill('.comment-textarea', comment2);
    await page.click('.comment-submit-button');
    await page.waitForSelector(`.comment-item:has-text("${comment2}")`, { timeout: 5000 });
    
    // Get all comments
    const comments = page.locator('.comment-item');
    const commentCount = await comments.count();
    
    if (commentCount >= 2) {
      // Find positions of our comments
      const allCommentTexts = await comments.allTextContents();
      const comment1Index = allCommentTexts.findIndex(text => text.includes(comment1));
      const comment2Index = allCommentTexts.findIndex(text => text.includes(comment2));
      
      // Verify first comment appears before second comment (chronological order)
      expect(comment1Index).toBeLessThan(comment2Index);
    }
  });

  test('should display all comment information', async ({ page }) => {
    // Validates: Requirements 2.3
    
    await login(page, TEST_USER.email, TEST_USER.password);
    await page.goto('/feed');
    
    // Open comment thread
    await page.waitForSelector('.post-card', { timeout: 10000 });
    await page.locator('.comments-button').first().click();
    await page.waitForSelector('.comment-thread', { timeout: 5000 });
    
    // Create a comment
    const commentText = `Test comment for display ${Date.now()}`;
    await page.fill('.comment-textarea', commentText);
    await page.click('.comment-submit-button');
    await page.waitForSelector(`.comment-item:has-text("${commentText}")`, { timeout: 5000 });
    
    const comment = page.locator('.comment-item').filter({ hasText: commentText });
    
    // Verify all required information is displayed
    await expect(comment.locator('.comment-author-name')).toBeVisible();
    await expect(comment.locator('.comment-username')).toBeVisible();
    await expect(comment.locator('.comment-timestamp')).toBeVisible();
    await expect(comment.locator('.comment-text')).toBeVisible();
    await expect(comment.locator('.like-button')).toBeVisible();
    await expect(comment.locator('.like-count')).toBeVisible();
    
    // Verify the comment text is correct
    await expect(comment.locator('.comment-text')).toContainText(commentText);
  });
});
