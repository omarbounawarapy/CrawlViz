/** The shared API client and the hooks over it: the only import path into `shared/api`. */
export { failureText } from "./failureText";
export {
  API_BASE_URL,
  API_STATUS_EVENT,
  ApiError,
  UnreachableError,
  isAbortError,
  request,
  requestText,
  type ErrorParam,
  type FieldProblem,
  type HttpMethod,
  type RequestOptions,
} from "./http";
export { useApiMutation, type ApiMutation } from "./useApiMutation";
export { useApiResource, type ApiResource } from "./useApiResource";
