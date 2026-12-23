import type { GenHost, StartHost } from './host';
import type { GenReply, GenRequest, Job } from './protocol';

type Prepare = Extract<GenRequest, { type: 'prepare' }>;

interface Member {
  host: GenHost | null;
  /** Unfinished systems on its list, the one it works on first. The others are ones it has begun. */
  list: string[];
}

/**
 * Several hosts that share one list of jobs. The most urgent systems are worked on at the same time, one
 * per host, and a host that has begun a system goes on with it. When a host fails, the others take over its
 * work. The pool fails with the last one.
 */
export const poolHost =
  (start: StartHost, size: number): StartHost =>
  (onReply, onFail) => {
    const members: Member[] = [];
    const finished = new Set<string>();
    let run = -1;
    let request: Prepare | null = null;
    let isDone = false;

    const dispose = () => {
      isDone = true;
      for (const { host } of members) host?.dispose();
    };
    const fail = (member: Member) => {
      if (isDone) return;
      members.splice(members.indexOf(member), 1);
      if (members.length > 0) {
        share();
        return;
      }
      isDone = true;
      onFail();
    };

    /** The system each host should work on: the most urgent ones, with whoever has begun them. */
    const assign = (systems: Job[]): Map<Member, Job> => {
      const heads = new Map<Member, Job>();
      const urgent = systems.slice(0, members.length);
      const left = urgent.filter((job) => {
        const owner = members.find((m) => !heads.has(m) && m.list.includes(job.key));
        if (owner) heads.set(owner, job);
        return !owner;
      });
      for (const member of members) {
        const job = heads.has(member) ? undefined : left.shift();
        if (job) heads.set(member, job);
      }
      return heads;
    };

    const share = () => {
      if (!request) return;
      const { map } = request;
      const jobs = request.jobs.filter((job) => !finished.has(job.key));
      const systems = jobs.filter((job) => job.kind === 'system');
      const legs = jobs.filter((job) => job.kind === 'leg');
      const heads = assign(systems);
      members.forEach((member, i) => {
        const head = heads.get(member);
        // Begun systems stay on the list, because a host drops what is missing from it.
        const paused = systems.filter((job) => job !== head && member.list.includes(job.key));
        const wanted = head ? [head, ...paused] : paused;
        const list = wanted.map((job) => job.key);
        // Legs take about a millisecond, so one host makes them all before anything else.
        const extra = i === 0 ? legs : [];
        if (extra.length === 0 && list.join() === member.list.join()) return;
        member.list = list;
        member.host?.send({ type: 'prepare', map, jobs: [...extra, ...wanted] });
      });
    };

    const receive = (reply: GenReply) => {
      if (isDone) return;
      if (reply.type === 'ready') onReply(reply);
      // Two hosts can have made the same system, when the first had to turn to something more urgent.
      if (!('key' in reply) || reply.run !== run || finished.has(reply.key)) return;
      finished.add(reply.key);
      for (const member of members) member.list = member.list.filter((key) => key !== reply.key);
      onReply(reply);
      share();
    };

    try {
      for (let i = 0; i < size; i++) {
        const member: Member = { host: null, list: [] };
        members.push(member);
        member.host = start(receive, () => fail(member));
      }
    } catch (error) {
      dispose();
      throw error;
    }

    const { kind } = members[0]!.host!;
    return {
      kind,
      send(message) {
        if (message.type === 'prepare') {
          request = message;
          share();
          return;
        }
        request = null;
        if (message.type === 'init') {
          run = message.run;
          finished.clear();
        }
        for (const member of members) {
          member.list = [];
          member.host?.send(message);
        }
      },
      dispose,
    };
  };
