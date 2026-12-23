it("sends the mail", async () => {
  const url = process.env.SMTP_URL;
  assert.ok(url, "SMTP_URL is missing");
  await send(url, message);
});
