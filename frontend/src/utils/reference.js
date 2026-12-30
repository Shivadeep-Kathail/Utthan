/**
 * What an event pass and the organiser's list both show, to compare them:
 * 5C3F E5BD, the end of the participation's ID. Whoever leaves and joins again
 * has another one.
 */
export const getReference = (participationId) =>
  participationId.slice(-8).toUpperCase().replace(/^.{4}/, '$& ');
