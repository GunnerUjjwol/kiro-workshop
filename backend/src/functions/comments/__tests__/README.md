# Comment Function Property-Based Tests

This directory contains property-based tests for the comment Lambda functions using `fast-check`.

## Setup

Install dependencies:

```bash
cd backend
npm install
```

## Running Tests

Run all tests:
```bash
npm test
```

Run tests in watch mode:
```bash
npm run test:watch
```

Run specific test file:
```bash
npm test deleteComment.property.test.js
```

## Test Structure

Each property test file follows this structure:

1. **Property Definition**: Clear comment describing the property being tested
2. **Test Implementation**: Uses `fast-check` with 100+ iterations
3. **Validation**: Verifies the property holds for all generated inputs
4. **Traceability**: References design document properties and requirements

## Property Tests for deleteComment

### Property 11: Comment Deletion Completeness
Verifies that deleted comments are removed from the database and not retrievable.

### Property 14: Comment Count Decrement
Verifies that deleting a comment decreases the post's comment count by exactly 1.

### Property 16: Authentication Requirement
Verifies that the handler requires authenticated user context.

### Property 17: Delete Authorization
Verifies that only the comment author can delete their comment (403 for others).

## Test Configuration

- **Test Runner**: Jest
- **Property Testing Library**: fast-check
- **Mocking**: aws-sdk-client-mock for DynamoDB operations
- **Iterations**: 100 runs per property test (configurable via `numRuns`)

## Coverage

These tests validate:
- Requirements 4.4, 4.5, 5.3, 7.4, 8.3, 8.4
- All correctness properties related to comment deletion
- Edge cases (missing parameters, non-existent comments, authorization failures)
