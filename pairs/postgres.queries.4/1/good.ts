try {
  await insertOrder(order);
} catch (err) {
  return toErrorResponse(err); // the one map from SQLSTATE to the error envelope
}
