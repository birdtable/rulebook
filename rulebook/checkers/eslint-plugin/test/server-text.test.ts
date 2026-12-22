import { serverText } from "../src/server-text/index.ts";
import { tester } from "./tester.ts";

const raw = (name: string) => ({ messageId: "raw", data: { name } });
const jsx = { parserOptions: { ecmaFeatures: { jsx: true } } };
const view = (code: string) => ({ code, filename: "src/views/form.tsx", languageOptions: jsx });

tester.run("server-text", serverText, {
  valid: [
    view(`const a = <ServerText>{error.detail}</ServerText>;`),
    view(`const a = <ServerText text={res.message} />;`),
    view(`const a = <p>{words.failed}</p>;`),
    view(`const a = <p>{format(error.detail)}</p>;`),
    view(`const a = <button onClick={() => log(error.detail)} />;`),
    view(`const a = <p>{error.detail ? words.failed : null}</p>;`),
    view(`const a = <p>{error.code}</p>;`),
    view(`const a = <p>{error[detail]}</p>;`),
    view(`const a = <p style={{ title: error.detail }} />;`),
    { ...view(`const a = <Raw>{error.detail}</Raw>;`), options: [{ marker: "Raw" }] },
  ],
  invalid: [
    { ...view(`const a = <p>{error.detail}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{res.message}</p>;`), errors: [raw("res.message")] },
    { ...view(`const a = <Alert title={error?.detail} />;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{query.error.detail}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{error!.detail as string}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{query.error!.detail}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{(query.error as ApiError).detail}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{(query?.error).detail}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{error["detail"]}</p>;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p dangerouslySetInnerHTML={{ __html: error.detail }} />;`), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{res.message ?? words.failed}</p>;`), errors: [raw("res.message")] },
    { ...view(`const a = <p>{open && res.message}</p>;`), errors: [raw("res.message")] },
    { ...view(`const a = <p>{open ? error.detail : null}</p>;`), errors: [raw("error.detail")] },
    { ...view("const a = <p>{`x ${error.detail}`}</p>;"), errors: [raw("error.detail")] },
    { ...view(`const a = <p>{"x " + res.message}</p>;`), errors: [raw("res.message")] },
    { ...view(`const a = <ServerText><p title={words.x} /></ServerText>;\nconst b = <p>{res.message}</p>;`), errors: [raw("res.message")] },
    { ...view(`const a = <p>{reply.body}</p>;`), options: [{ raw: ["reply.body"] }], errors: [raw("reply.body")] },
  ],
});
