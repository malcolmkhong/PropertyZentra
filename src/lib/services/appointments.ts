/**
 * Public barrel for viewing and calendar booking services.
 * Implementation is split by concern; existing import paths stay unchanged.
 */
export {
  APPOINTMENT_STATUSES,
  AppointmentError,
  RESPONSE_NOTE_MAX,
  type AppointmentActor,
} from "./appointment-shared";
export {
  APPOINTMENT_STATUS_FLOW,
  REQUESTER_CANCELLABLE_STATUSES,
  REQUESTER_CANCEL_NOTE,
} from "@/lib/appointments/appointment-rules";
export {
  getAgentAvailability,
  updateAgentAvailability,
  listAvailableSlots,
  type AvailableSlot,
  type AvailabilityConfig,
} from "./appointment-availability";
export { checkViewingRequest, requestViewing, respondToViewing, cancelOwnViewing, type ViewingRequest } from "./appointment-viewing";
export { proposeAppointmentTime, respondToProposal, markAppointmentNoShow } from "./appointment-proposals";
