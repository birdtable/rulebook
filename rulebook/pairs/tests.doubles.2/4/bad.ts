import * as repository from "./repository";
import { clock } from "@/clock";

vi.spyOn(repository, "save");
jest.spyOn(clock, "now");
