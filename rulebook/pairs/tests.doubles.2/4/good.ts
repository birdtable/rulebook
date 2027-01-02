import * as sdk from "third-party-sdk";
import { total } from "./total";

vi.spyOn(sdk, "send");
vi.spyOn(console, "log");
