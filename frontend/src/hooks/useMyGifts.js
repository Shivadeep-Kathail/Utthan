import { useCallback, useEffect, useRef, useState } from 'react';
import { getMyDonations } from '@/api/donations.api';
import { getMyPledges } from '@/api/goodsDonations.api';
import { getTotalGiven } from '@/utils/donations';
import { asksFor } from '@/utils/needs';

/**
 * What the visitor gave to a campaign.
 *
 *   donations     all of their donations, also those that were never paid
 *   amount        in rupees, only payments that were confirmed
 *   pledges       all of their goods pledges, with the newest first
 *   addDonation, addPledge
 *                 show one that the server has just confirmed
 *   reloadPledges after one was cancelled
 *
 * Loaded only when `isAsked`: they are logged in, and can give. The page works
 * without it: the dashboard lists the same gifts.
 */
export function useMyGifts({ campaign, isAsked }) {
  const [donations, setDonations] = useState([]);
  const [pledges, setPledges] = useState([]);
  const { _id: id } = campaign;
  const isMoney = isAsked && asksFor(campaign, 'money');
  const isGoods = isAsked && asksFor(campaign, 'goods');

  // The campaign of a gift is null when it was erased
  const keepOwn = useCallback(
    (gifts = []) => gifts.filter((gift) => gift.campaign?._id === id),
    [id],
  );

  useEffect(() => {
    if (!isMoney) return undefined;
    let ignore = false;
    getMyDonations()
      .then(({ data }) => {
        if (!ignore) setDonations(keepOwn(data?.donations));
      })
      .catch(() => {});
    return () => { ignore = true; };
  }, [isMoney, keepOwn]);

  const lastRequest = useRef(0);
  const reloadPledges = useCallback(async () => {
    lastRequest.current += 1;
    const number = lastRequest.current;
    try {
      const { data } = await getMyPledges();
      // Otherwise it was overtaken by something newer
      if (number === lastRequest.current) setPledges(keepOwn(data?.donations));
    } catch {
      // What is on the screen is good enough
    }
  }, [keepOwn]);

  useEffect(() => {
    if (isGoods) reloadPledges();
  }, [isGoods, reloadPledges]);

  return {
    donations,
    amount: getTotalGiven(donations),
    pledges,
    addDonation: (donation) => setDonations((all) => [...all, donation]),
    addPledge: (pledge) => {
      lastRequest.current += 1; // an answer on its way may not have it yet
      setPledges((all) => [pledge, ...all]);
    },
    reloadPledges,
  };
}
