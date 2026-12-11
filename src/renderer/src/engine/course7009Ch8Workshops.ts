import type { WModule } from './workshops'

// Course 7009 — DeltaV Implementation I using DeltaV Operate (v15.LTS, Rev 1)
// Module 8: Sequential Function Charts (SFCs) (PDF pages 295–331)

export const COURSE_7009_CHAPTER8: WModule = {
  module: '7009 · Ch 8 Sequential Function Charts (SFCs)',
  workshops: [
    {
      id: '7009-ch8-reading',
      title: 'Sequential Function Charts (reading), pp 295 to 315 and 331',
      objective:
        'Define the application and execution of a Sequential Function Chart (SFC), Steps, Step Action Types and Non-Stored vs Stored Action Qualifiers, Transitions, Selective/Parallel Divergence and Convergence, and built-in SFC parameters (INITIAL_STATE, COMMAND, STATE).',
      note: 'Review pages 295–315 before building STARTUP_T101 and SHUTDOWN_T101. Tick each item after reviewing the concepts.',
      steps: [
        {
          id: '7009-8r-1',
          text: 'SFC Elements, Palette & Action View (pp 298–302): SFCs control time/event sequences using Steps (execute actions), Transitions (boolean conditions determining when to advance), and Terminations (end of sequence). Select a Step to view/add its actions in Action View (right-click > Add… or ribbon Step Action).',
          goto: 'studio'
        },
        {
          id: '7009-8r-2',
          text: 'Step Action Types & Action Qualifiers (pp 303–307): Three action types — Assignment (expression := destination), Boolean (sets local Boolean parameter), and Non-Boolean (executes an embedded Function Block). Non-Stored qualifiers: N (Non-Stored), R (Reset), L (Time Limited), D (Delayed), P (Pulse). Stored qualifiers: S (Set/Stored), SD (Stored & Delayed), DS (Delayed & Stored), SL (Stored & Time Limited).',
          goto: 'studio'
        },
        {
          id: '7009-8r-3',
          text: 'Transitions & SFC Execution Paths (pp 308–310): Right-click a Transition > Properties… to define its condition (using Expression Assistant). Charts support Selective Divergence/Convergence (single line, mutually exclusive branches) and Parallel Divergence/Convergence (double bar, concurrent legs synchronized at a join).',
          goto: 'studio'
        },
        {
          id: '7009-8r-4',
          text: 'Built-in SFC Parameters & SFC Dynamo (pp 311–315): INITIAL_STATE ($sfc_initial_states: Sequence Active default, or Sequence Idle so no steps run on download), COMMAND ($sfc_commands: Start Sequence, Stop Sequence, Reset Sequence — changed online only), and STATE ($sfc_states: Sequence Idle, Sequence Active, Sequence Stopped, Sequence Completed, Sequence Blocked), displayed with frsSFCandPhases > dynSFC_.',
          goto: 'builder'
        }
      ]
    },
    {
      id: '7009-ch8-startup',
      title: 'Workshop – Creating STARTUP_T101 (pp 316 to 324)',
      objective:
        'Identify Tank101 parameter paths, configure SFC STARTUP_T101 with INITIAL_STATE = Sequence Idle, display COMMAND and dynSFC_ on Tank101, and verify startup execution and reset in DeltaV Operate (Run).',
      note: 'In DeltaV Explorer right-click PLANT_AREA_A > New > Control Module…, set Algorithm type = Sequential Function Chart, name it STARTUP_T101, and open in Control Studio. Add 4 Steps + Termination from All SFC Items: (1) SET_TNK_LEVEL (\'//LEVEL-101/CAS_SP.CV\' := 500, transition \'//LI-101/AI1/PV.CV\' > 495), (2) OPEN_BLK_VLV (\'//XV-101/DO1/SP_D.CV\' := 1, transition \'//XV-101/DI1/PV_D.CV\' = 1), (3) SET_FLOW_RATE (\'//FIC-102/PID1/MODE.TARGET\' := AUTO and \'//FIC-102/PID1/SP.CV\' := 50, transition \'//FIC-102/PID1/OUT.CV\' > 30), (4) START_PUMP (\'//MTR-102/DC1/SP_D.CV\' := \'mtr2-sp:START\', transition \'//MTR-102/DC1/PV_D.CV\' = \'mtr2-pv:RUNNING\') -> Termination. Open Parameter Filtering, tick Advanced Configuration (leaving Common Configuration checked), change INITIAL_STATE to Sequence Idle, Assign To Node (CTLR), click View > Check, Save, and Download. On Tank101 add datalink DVSYS.STARTUP_T101/COMMAND.A_CV (Data Entry Expert > Multi-Item Select) and dynamo frsSFCandPhases > dynSFC_ (MODULE = STARTUP_T101), Save, switch to Run, shut down process, set COMMAND = Start Sequence until Sequence Completed, then set COMMAND = Reset Sequence -> Sequence Idle.',
      steps: [
        { id: '7009-8a-paths', text: 'Parameter Paths (p 317). Reference the Tank101 process parameter paths (LEVEL-101/CAS_SP, LI-101/AI1/PV, XV-101/DO1/SP_D, XV-101/DI1/PV_D, FIC-102/PID1/MODE.TARGET, SP, OUT, MTR-102/DC1/SP_D, PV_D) in your SFC actions and transitions.', goto: 'studio' },
        { id: '7009-8a-1', text: 'Step 1. Create a new Control Module in PLANT_AREA_A, set Algorithm Type to Sequential Function Chart, and name it STARTUP_T101.', goto: 'explorer' },
        { id: '7009-8a-2', text: 'Step 2. Open STARTUP_T101 in Control Studio.', goto: 'studio' },
        { id: '7009-8a-3', text: 'Step 3. Add the Steps, Transitions, and Termination from the All SFC Items palette.', goto: 'studio' },
        { id: '7009-8a-4', text: 'Step 4. Define the action expressions and transitions to start up Tank101 (set tank level, open XV-101, set FIC-102 to AUTO & 50 GPM, and start MTR-102).', goto: 'studio' },
        { id: '7009-8a-5', text: 'Step 5. Double-click Filtered by: in Parameter View, select Advanced Configuration, and leave Common Configuration checked.', goto: 'studio' },
        { id: '7009-8a-6', text: 'Step 6. Change the SFC parameter INITIAL_STATE to Sequence Idle.', goto: 'studio' },
        { id: '7009-8a-7', text: 'Step 7. Assign STARTUP_T101 to your controller (Assign To Node or Module Properties).', goto: 'studio' },
        { id: '7009-8a-8', text: 'Step 8. Save and Download STARTUP_T101.', goto: 'studio' },
        { id: '7009-8a-9', text: 'Step 9. Click the Check button on the View tab to verify STARTUP_T101 has no algorithm errors.', goto: 'studio' },
        { id: '7009-8a-10', text: 'Step 10. On Tank101 in DeltaV Operate (Configure), add datalink STARTUP_T101/COMMAND.A_CV with Data Entry Expert – Multi-Item Select.', goto: 'builder' },
        { id: '7009-8a-11', text: 'Step 11. Add the dynSFC_ dynamo from frsSFCandPhases to Tank101 (replace MODULE with STARTUP_T101) and Save Tank101.', goto: 'builder' },
        { id: '7009-8a-13', text: 'Steps 12–13. In Run, shut down the process manually, set STARTUP_T101 COMMAND to Start Sequence, and verify the sequence executes and completes (Sequence Completed).', goto: 'builder' },
        { id: '7009-8a-14', text: 'Step 14. Set STARTUP_T101 COMMAND to Reset Sequence and verify STATE changes from Sequence Completed to Sequence Idle.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch8-shutdown',
      title: 'Workshop – Create SHUTDOWN_T101 (pp 325 to 327)',
      objective:
        'Configure SFC SHUTDOWN_T101 to stop MTR-102, close XV-101, and close FIC-102’s valve, add SHUTDOWN_T101 COMMAND and dynSFC_ to Tank101, and test startup followed by automated shutdown in Run.',
      note: 'Create SFC SHUTDOWN_T101 in PLANT_AREA_A, open in Control Studio, and define steps to stop MTR-102 (wait STOPPED), close XV-101 (wait DI1/PV_D = 0), and set FIC-102 to MAN & OUT = 0% (wait OUT < 1%) -> Termination (Hint: you may also use File > Import Solution to import SHUTDOWN_T101 from 7009_Start\\Student_Solutions). Set INITIAL_STATE = Sequence Idle, Assign To Node (CTLR), Save, and Download. On Tank101 add datalink DVSYS.SHUTDOWN_T101/COMMAND.A_CV (Multi-Item Select) and frsSFCandPhases > dynSFC_ (MODULE = SHUTDOWN_T101), Save, switch to Run, run STARTUP_T101 (Start Sequence), then set SHUTDOWN_T101 COMMAND = Start Sequence and verify it shuts down Tank101 and completes.',
      steps: [
        { id: '7009-8b-1', text: 'Step 1. Create a new Control Module in PLANT_AREA_A, set Algorithm Type to Sequential Function Chart, and name it SHUTDOWN_T101.', goto: 'explorer' },
        { id: '7009-8b-2', text: 'Step 2. Open SHUTDOWN_T101 in Control Studio.', goto: 'studio' },
        { id: '7009-8b-3', text: 'Step 3. Define action expressions and transitions to shut down Tank101 (stop MTR-102, close XV-101, close FIC-102 valve, ending in Termination — or import from Student_Solutions).', goto: 'studio' },
        { id: '7009-8b-4', text: 'Step 4. Change the SFC parameter INITIAL_STATE of SHUTDOWN_T101 to Sequence Idle.', goto: 'studio' },
        { id: '7009-8b-5', text: 'Step 5. Assign SHUTDOWN_T101 to your controller.', goto: 'studio' },
        { id: '7009-8b-6', text: 'Step 6. Save and Download SHUTDOWN_T101.', goto: 'studio' },
        { id: '7009-8b-7', text: 'Step 7. Add datalink SHUTDOWN_T101/COMMAND.A_CV (Data Entry Expert – Multi-Item Select) to Tank101.', goto: 'builder' },
        { id: '7009-8b-8', text: 'Step 8. Add the dynSFC_ dynamo from frsSFCandPhases (MODULE = SHUTDOWN_T101) to Tank101 and Save Tank101.', goto: 'builder' },
        { id: '7009-8b-9', text: 'Step 9. In DeltaV Operate (Run), use STARTUP_T101 (Start Sequence) to start up the Tank101 process.', goto: 'builder' },
        { id: '7009-8b-10', text: 'Step 10. Set SHUTDOWN_T101 COMMAND to Start Sequence and verify the shutdown sequence executes and completes properly.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch8-opt-messages',
      title: 'Optional Workshop 1 – Create Messages (p 328)',
      objective:
        'Create operator messages using a Named Set, add an SFC parameter named MESSAGE, update MESSAGE in step actions, and display MESSAGE on Tank101.',
      note: '1. In DeltaV Explorer > Setup > Named Sets right-click > New > Named Set (e.g. NS-T101) with at least 3 operator wait messages. 2. In Control Studio on STARTUP_T101 (Edit mode), click Module Parameter (or right-click Parameter View > Add…), create MESSAGE of type Named Set bound to NS-T101. 3. Add Assignment actions (\'MESSAGE.CV\' := \'NS-T101:<State>\') to steps, Save, and Download. 4. In DeltaV Operate (Configure) stamp datalink DVSYS.STARTUP_T101/MESSAGE.A_CV on Tank101 and Save.',
      steps: [
        { id: '7009-8c-1', text: 'Hint 1. Create a Named Set with operator status messages (at least 3 entries).', goto: 'explorer' },
        { id: '7009-8c-2', text: 'Hint 2. Create an SFC parameter named MESSAGE on STARTUP_T101 (or SHUTDOWN_T101) bound to your Named Set.', goto: 'studio' },
        { id: '7009-8c-3', text: 'Hints 3–4. Add step actions updating MESSAGE, Save & Download the SFC, and add a MESSAGE datalink to Tank101.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch8-opt-resetlock',
      title: 'Optional Workshop 2 – Reset MTR-102’s Lock (p 329)',
      objective:
        'Modify STARTUP_T101 so that it resets MTR-102’s interlock latch before starting MTR-102, then Save and Download.',
      note: 'Open STARTUP_T101 in Control Studio (Edit mode), select a step prior to starting MTR-102 (such as OPEN_BLK_VLV or SET_FLOW_RATE, or a dedicated reset step), add an Assignment action \'//MTR-102/DC1/RESET_D.CV\' := 1 (Pulse qualifier P), Save, and Download STARTUP_T101.',
      steps: [
        { id: '7009-8d-1', text: 'Modify STARTUP_T101 to include an action resetting MTR-102’s lock (\'//MTR-102/DC1/RESET_D.CV\' := 1), Save, and Download.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch8-opt-alarm',
      title: 'Optional Workshop 3 – Add Alarm (p 330)',
      objective:
        'Configure an SFC execution-time alarm (e.g. > 30 seconds) using an Alarm Type, SFC Function Block, SFC Alarm, and Non-Boolean step action.',
      note: 'Open STARTUP_T101 (or SHUTDOWN_T101) in Control Studio (Edit mode), click Alarm on the Home ribbon to add a Custom Alarm Type, an ALARM Function Block (ACTION_TIME > 30 s), and an enabled SFC Alarm, then add a Non-Boolean step action referencing that block (e.g. \'TIMECHK\'), Save, and Download.',
      steps: [
        { id: '7009-8e-1', text: 'Hints 1–4. Add an Alarm Type, SFC Function Block (ACTION_TIME), enabled SFC Alarm, and Non-Boolean step action starting the block; Save and Download.', goto: 'studio' }
      ]
    }
  ]
}
