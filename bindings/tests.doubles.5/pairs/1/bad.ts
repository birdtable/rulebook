import nock from "nock";

nock("https://api.example.com").get("/a").reply(200, {});
