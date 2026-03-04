# E2E Tests for Post Comments Feature

This directory contains end-to-end tests for the post comments feature using Playwright.

## Test Coverage

The test suite covers the following critical user flows:

### 1. Comment Creation Flow (`comments.spec.ts`)
- ✅ Create a comment on a post
- ✅ Verify comment appears immediately in thread
- ✅ Verify comment count increments
- ✅ Validate empty comment rejection
- ✅ Validate 500 character limit enforcement

**Validates Requirements:** 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 5.2, 9.1

### 2. Comment Like/Unlike Flow (`comments.spec.ts`)
- ✅ Like a comment
- ✅ Verify like count increments
- ✅ Verify visual indication of liked state
- ✅ Unlike a comment
- ✅ Verify like count decrements
- ✅ Verify round-trip (like → unlike → original state)

**Validates Requirements:** 3.1, 3.2, 3.3, 3.5, 3.6

### 3. Comment Deletion Flow (`comments.spec.ts`)
- ✅ Delete own comment with confirmation
- ✅ Verify comment removed from thread
- ✅ Verify comment count decrements
- ✅ Verify delete button only visible for own comments

**Validates Requirements:** 4.1, 4.2, 4.3, 4.4, 4.6, 5.3

### 4. Pagination (`comments.spec.ts`)
- ✅ Load more comments when >10 exist
- ✅ Verify previously loaded comments remain visible
- ✅ Handle threads with <10 comments gracefully

**Validates Requirements:** 2.5, 2.6

### 5. Error Handling (`comments.spec.ts`)
- ✅ Display empty state when no comments exist
- ✅ Show character counter warning near limit
- ✅ Disable submit for invalid input
- ✅ Display validation errors inline

**Validates Requirements:** 1.5, 1.6, 2.4, 4.2, 9.1, 9.2, 9.3

### 6. Comment Display (`comments.spec.ts`)
- ✅ Display comments in chronological order (oldest first)
- ✅ Show all comment information (author, username, timestamp, text, likes)
- ✅ Format timestamps appropriately

**Validates Requirements:** 2.2, 2.3

## Running the Tests

### Prerequisites

1. **Backend must be deployed** - The tests run against the live API endpoint configured in `frontend/.env`
2. **Test users must exist** - The following test users should be registered in Cognito:
   - `testuser@example.com` / `TestPassword123!`
   - `testuser2@example.com` / `TestPassword123!` (optional, for multi-user tests)

### Commands

```bash
# Run all E2E tests (headless)
cd frontend
yarn test:e2e

# Run tests with UI (interactive mode)
yarn test:e2e:ui

# Run tests in headed mode (see browser)
yarn test:e2e:headed

# Run specific test file
yarn test:e2e tests/e2e/comments.spec.ts

# Run tests in specific browser
yarn test:e2e --project=chromium
yarn test:e2e --project=firefox
yarn test:e2e --project=webkit
```

### Test Configuration

Tests are configured in `playwright.config.ts`:
- **Base URL:** `http://localhost:5173` (Vite dev server)
- **Browsers:** Chromium, Firefox, WebKit
- **Retries:** 2 retries in CI, 0 locally
- **Web Server:** Automatically starts `npm run dev` before tests

## Test Structure

### Main Test File
- `comments.spec.ts` - All comment feature E2E tests organized by flow

### Helper Utilities
- `helpers.ts` - Reusable test utilities:
  - `login()` - Login helper
  - `logout()` - Logout helper
  - `createPost()` - Create test post
  - `openFirstCommentThread()` - Open comment thread
  - `createComment()` - Create a comment
  - `getCommentCount()` - Get comment count from UI
  - `getLikeCount()` - Get like count from UI

## Test Data

Test users are defined in `helpers.ts`:
```typescript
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
```

## Debugging Tests

### View Test Report
After running tests, view the HTML report:
```bash
npx playwright show-report
```

### Debug Specific Test
```bash
# Run in debug mode
yarn test:e2e --debug

# Run specific test in debug mode
yarn test:e2e tests/e2e/comments.spec.ts --debug -g "should allow user to create a comment"
```

### View Traces
Traces are captured on first retry. View them in the HTML report or:
```bash
npx playwright show-trace trace.zip
```

## Known Limitations

1. **Multi-user tests are skipped** - Tests requiring multiple users (e.g., verifying delete button not shown for other users' comments) are currently skipped as they require complex test setup.

2. **Test data cleanup** - Tests create comments but don't clean them up. Consider implementing cleanup hooks if test data accumulates.

3. **Timing dependencies** - Some tests use `waitForTimeout()` for optimistic UI updates. These could be replaced with more robust waiting strategies if flakiness occurs.

## CI/CD Integration

The tests are configured for CI environments:
- Retries enabled (2 retries)
- Single worker (sequential execution)
- `forbidOnly` enabled (prevents `.only()` in CI)

To run in CI mode:
```bash
CI=true yarn test:e2e
```

## Troubleshooting

### Tests fail with "Target closed" error
- Ensure the dev server is running and accessible at `http://localhost:5173`
- Check that the API endpoint in `.env` is correct and accessible

### Tests fail with authentication errors
- Verify test users exist in Cognito
- Check that credentials in `helpers.ts` match registered users
- Ensure Cognito configuration in `.env` is correct

### Tests are flaky
- Increase timeout values in `playwright.config.ts`
- Add more explicit waits instead of `waitForTimeout()`
- Check network conditions and API response times

### "Load More" button not found
- This is expected if posts have <10 comments
- The test handles this gracefully by checking visibility first

## Future Improvements

1. **Add test data setup/teardown** - Create and clean up test data programmatically
2. **Implement multi-user scenarios** - Enable tests that require multiple authenticated users
3. **Add visual regression tests** - Use Playwright's screenshot comparison
4. **Add performance tests** - Measure and assert on response times
5. **Mock API responses** - Add tests that don't require live backend
6. **Add accessibility tests** - Use Playwright's accessibility testing features
