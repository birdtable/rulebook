import { mapError } from "../../core/middleware/error-mapper.js";
import { value } from "./list/handler.js";
export const result = mapError(value);
