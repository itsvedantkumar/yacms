/** Errors whose message is safe to show to staff as it is. */
export class ValidationError extends Error {
  override name = 'ValidationError';

  constructor(
    message: string,
    readonly field?: string
  ) {
    super(message);
  }
}

export class ForbiddenError extends Error {
  override name = 'ForbiddenError';

  constructor(message = 'You are not allowed to do this.') {
    super(message);
  }
}

export class NotFoundError extends Error {
  override name = 'NotFoundError';

  constructor(message = 'Not found.') {
    super(message);
  }
}

export class ConflictError extends Error {
  override name = 'ConflictError';
}

export class UnauthenticatedError extends Error {
  override name = 'UnauthenticatedError';

  constructor(message = 'Please sign in again.') {
    super(message);
  }
}
