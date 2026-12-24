import { nameKey } from './friend.js';
import type { SessionMember } from './session.js';

/**
 * One friend profile, one seat.
 *
 * A friendId is a label for all-time history, not a login. Still, two phones
 * claiming the same label in one lobby is almost always "I tested on the other
 * device and now I am here" — not two people who both want to be Milan. The
 * join path reclaims the old seat for the exact same profile id. A forked
 * normalized name is detected too, but requires host intervention rather than
 * auto-evicting a different profile.
 *
 * Guests never claim or reclaim a profile. No profile grants control of the
 * game or access to another player's private cards.
 */

export interface OccupiedFriendSeat {
  uid: string;
  friendId: string;
  friendName?: string;
}

export interface FriendSeatClaim {
  friendId: string;
  friendName?: string;
}

/** Active seated member holding this friend label, if any, excluding `ownUid`. */
export function occupiedFriendSeat(
  members: SessionMember[],
  seating: string[],
  ownUid: string,
  claim: FriendSeatClaim | string,
): OccupiedFriendSeat | null {
  const friendId = typeof claim === 'string' ? claim : claim.friendId;
  const friendName = typeof claim === 'string' ? undefined : claim.friendName;
  // Guests carry names for display only; they can never claim a profile.
  if (!friendId) return null;
  const seated = new Set(seating);

  if (friendId) {
    const byId = members.find((member) => member.uid !== ownUid
      && seated.has(member.uid)
      && member.leftAtRound === null
      && member.friendId === friendId);
    if (byId?.friendId) {
      return {
        uid: byId.uid,
        friendId: byId.friendId,
        ...(byId.friendName ? { friendName: byId.friendName } : {}),
      };
    }
  }

  const key = nameKey(friendName ?? '');
  if (!key) return null;
  const byName = members.find((member) => member.uid !== ownUid
    && seated.has(member.uid)
    && member.leftAtRound === null
    && !!member.friendId
    && nameKey(member.friendName ?? '') === key);
  if (!byName?.friendId) return null;
  return {
    uid: byName.uid,
    friendId: byName.friendId,
    ...(byName.friendName ? { friendName: byName.friendName } : {}),
  };
}

/**
 * Only an identical, nonempty profile id is an automatic transfer.
 * A legacy fork with a matching name (or multiple occupied seats) needs
 * the host to resolve the ambiguity; don't evict a different identity.
 */
export function reclaimableFriendSeat(
  members: SessionMember[], seating: string[], ownUid: string, claim: FriendSeatClaim,
): OccupiedFriendSeat | null {
  const match = occupiedFriendSeat(members, seating, ownUid, claim);
  if (!match) return null;
  if (match.friendId !== claim.friendId || occupiedFriendSeat(
    members.filter((member) => member.uid !== match.uid), seating, ownUid, claim,
  )) {
    throw duplicateFriendProfileError(match.friendName);
  }
  return match;
}

export function assertUniqueFriendProfiles(
  members: SessionMember[],
  seating: string[],
): void {
  const byUid = new Map(members.map((member) => [member.uid, member]));
  const seenIds = new Map<string, SessionMember>();
  const seenNames = new Map<string, SessionMember>();
  for (const uid of seating) {
    const member = byUid.get(uid);
    if (!member?.friendId) continue;
    if (seenIds.has(member.friendId)) {
      throw duplicateFriendProfileError(member.friendName);
    }
    seenIds.set(member.friendId, member);
    const key = nameKey(member.friendName ?? '');
    if (key) {
      if (seenNames.has(key)) throw duplicateFriendProfileError(member.friendName);
      seenNames.set(key, member);
    }
  }
}

export function assertFriendProfileAvailable(
  members: SessionMember[],
  seating: string[],
  ownUid: string,
  friendId: string,
  friendName?: string,
): void {
  const occupied = occupiedFriendSeat(members, seating, ownUid, { friendId, friendName });
  if (occupied) throw duplicateFriendProfileError(occupied.friendName);
}

export function duplicateFriendProfileError(name?: string): Error {
  const profile = name ? ` \u201c${name}\u201d` : '';
  return new Error(
    `Profiel${profile} wordt al gebruikt op een ander apparaat in deze kamer. `
    + 'Vraag de tafelbeheerder het oude apparaat te verwijderen onder Spelers beheren, of kies via Menu > '
    + 'Profielen voor Eenmalig spelen (geen statistieken).',
  );
}
