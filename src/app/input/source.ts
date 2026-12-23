import type {
  CruiseInput,
  CruisePolicy,
  CruiseState,
  TransitInput,
  TransitPolicy,
  TransitState,
} from '@/contracts';
import { type FlightInput, InputState, type SlingInput } from './state';
import { type Tape, TapePlayer, TapeRecorder } from './tape';

/** A tape for either mode, or for a whole run: `transit` and `cruise` runs are consumed separately. */
export interface GameTape {
  transit?: Tape<TransitInput>;
  cruise?: Tape<CruiseInput>;
}

/**
 * Input for each tick. The first of these that has something to say wins:
 * tape, autopilot, scripted input from tests, the player's devices.
 */
export class InputSource {
  readonly devices = new InputState();
  readonly transit: SlingInput = { anchor: false, steer: 0, boost: false, reel: 0 };
  readonly cruise: FlightInput = { yaw: 0, pitch: 0, boost: false, dodge: false };

  private scripted: Partial<SlingInput & FlightInput> | null = null;
  private transitTape: TapePlayer<TransitInput> | null = null;
  private cruiseTape: TapePlayer<CruiseInput> | null = null;
  private transitLog = new TapeRecorder<TransitInput>();
  private cruiseLog = new TapeRecorder<CruiseInput>();

  /** Merges into the scripted input. Null hands control back to the devices. */
  script(partial: Partial<SlingInput & FlightInput> | null): void {
    this.scripted = partial && { ...this.scripted, ...partial };
  }

  play(tape: GameTape): void {
    this.transitTape = tape.transit ? new TapePlayer(tape.transit) : null;
    this.cruiseTape = tape.cruise ? new TapePlayer(tape.cruise) : null;
  }

  /** Everything flown since the last `startRecording`. */
  recording(): Required<GameTape> {
    return { transit: this.transitLog.tape, cruise: this.cruiseLog.tape };
  }

  startRecording(): void {
    this.transitLog = new TapeRecorder();
    this.cruiseLog = new TapeRecorder();
  }

  readTransit(state: TransitState, pilot: TransitPolicy | null): SlingInput {
    const out = this.transit;
    out.anchor = false;
    out.steer = 0;
    out.boost = false;
    out.reel = 0;
    if (!this.transitTape?.read(out)) {
      if (pilot) pilot.act(state, out);
      else if (this.scripted) {
        out.anchor = this.scripted.anchor ?? false;
        out.steer = this.scripted.steer ?? 0;
        out.boost = this.scripted.boost ?? false;
        out.reel = this.scripted.reel ?? 0;
      } else this.devices.readTransit(out);
    }
    this.transitLog.push(out);
    return out;
  }

  readCruise(state: CruiseState, pilot: CruisePolicy | null): FlightInput {
    const out = this.cruise;
    out.yaw = 0;
    out.pitch = 0;
    out.boost = false;
    out.dodge = false;
    if (!this.cruiseTape?.read(out)) {
      if (pilot) pilot.act(state, out);
      else if (this.scripted) {
        out.yaw = this.scripted.yaw ?? 0;
        out.pitch = this.scripted.pitch ?? 0;
        out.boost = this.scripted.boost ?? false;
        out.dodge = this.scripted.dodge ?? false;
      } else this.devices.readCruise(out);
    }
    this.cruiseLog.push(out);
    return out;
  }
}
