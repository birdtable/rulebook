export function answer(err: unknown) {
  if (isFileError(err) && err.code === "EPERM") return forbidden();
  return toErrorResponse(err);
}
