/**
 * Donations, pledges and participations outlive their campaign: it can be
 * hidden, deleted or even erased. This describes the campaign to the person
 * the record belongs to, and says whether its page can still be opened.
 *
 * Usage: Model.find().populate('campaign', withCampaign.FIELDS), then
 * records.map(withCampaign). An erased campaign becomes null.
 */
const { PUBLIC_STATUSES } = require('../models/campaignModel');

const withCampaign = (record) => {
  const result = record.toObject();
  const campaign = result.campaign;
  result.campaign = campaign && {
    _id: campaign._id,
    title: campaign.title,
    slug: campaign.slug,
    status: campaign.isDeleted ? 'deleted' : campaign.status,
    isPublic: !campaign.isDeleted && PUBLIC_STATUSES.includes(campaign.status),
  };
  return result;
};

withCampaign.FIELDS = 'title slug status isDeleted';

module.exports = withCampaign;
