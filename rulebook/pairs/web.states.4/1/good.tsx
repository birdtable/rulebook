export function LoadFailed({ error }: { error: ApiError }) {
  return <p role="alert">{causeText(error.code)}</p>;
}
export const onError = (e: Error) => logger.error(e.message);
