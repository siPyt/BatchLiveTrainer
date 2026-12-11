import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 5: Cold Restart, PDF pages 225..237.

export const COURSE_7009_CHAPTER5: WModule = {
  module: '7009 · Ch 5 Cold Restart',
  workshops: [
    {
      id: '7009-ch5-reading',
      title: 'Cold Restart (reading), pp 225 to 232',
      objective: 'Define Cold Restart and the Restore parameter value after restart option (Module 5 objectives, p 226).',
      note: 'Reference material from Course 7009 Module 5. Tick each item after reviewing the concept and finding the matching setting in DeltaV Explorer and Control Studio.',
      steps: [
        {
          id: '7009-5r-1',
          text: 'Cold Restart (pp 228–230): after a power failure the controller restarts without manual intervention and without any other device on the network, downloading itself from the configuration in its cold restart memory. It commissions and downloads itself only if power returns within (less than or equal to) the cold restart time. CTLR → Properties → Controller tab → Cold Restart: Always Disabled, Always Enabled (maximum time), or Enabled Within A Time Limit (Days 0–30, Hours 0–23, Minutes 0–59). A UPS between the AC supply and the controller power supply is recommended for short interruptions.',
          goto: 'explorer'
        },
        {
          id: '7009-5r-2',
          text: 'Restore Parameter Value After Restart (pp 231–232): when the module-level Restore parameter values after restart (module Properties → General) AND the parameter-level Restore parameter value after restart (parameter Properties) are both checked, the current operating value stored in non-volatile memory (NVM) is restored after a cold restart. Otherwise the parameter returns to its configured value. Function block parameters that support the feature (for the AO block: BAD_MASK, CAS_IN, IO_OPTS, PV_SCALE, RCAS_IN, SHED_OPT, SHED_TIME, SIMULATE, SP_HI_LIM, SP_LO_LIM, SP_RATE_DN, SP_RATE_UP, XD_SCALE) do so automatically when the module is enabled.',
          goto: 'studio'
        }
      ]
    },
    {
      id: '7009-ch5-coldrestart',
      title: 'Workshop – Controller Cold Restart (pp 233 to 236)',
      objective: 'Enable Cold Restart on the controller, identify the Cold Restart options, remove and reconnect controller power, and restore CAS_SP of LEVEL-101 after a restart.',
      note: 'Step 1: in DeltaV Explorer right-click CTLR > Properties > Controller tab, set Cold Restart = Enabled Within A Time Limit, Days 0, Hours 0, Minutes 5, OK. Step 2: right-click CTLR > Download > Changed Setup Data > Yes > Close. Steps 3 and 8: open Physical Network (top ribbon) and click Power Loss on CTLR; wait (45 s, then 30 s) and click Restore Power. Step 4: open LEVEL-101 in Control Studio, Properties > General > check Restore parameter values after restart > OK. Step 5: double-click CAS_SP (diagram or Parameter View) > check Restore parameter value after restart > OK. Step 6: Save, then Download > Yes > Close. Step 7: On-Line, double-click CAS_SP, enter 550, OK (or write 550 from Tank101 in DeltaV Operate Run).',
      steps: [
        { id: '7009-5a-1', text: 'Step 1. Set Cold Restart to 5 minutes for your controller (CTLR → Properties → Controller tab → Enabled Within A Time Limit, 0 days, 0 hours, 5 minutes).', goto: 'explorer' },
        { id: '7009-5a-2', text: 'Step 2. Download the Changed Setup Data for the controller (right-click CTLR → Download → Changed Setup Data).', goto: 'explorer' },
        { id: '7009-5a-3', text: 'Step 3. Remove power from the controller and reconnect it after 45 seconds (Physical Network → Power Loss, then Restore Power). Note what Explorer and Diagnostics show, whether CTLR comes back commissioned and configured, and the on-line value of CAS_SP.', goto: 'hardware' },
        { id: '7009-5a-4', text: 'Step 4. Enable Restore parameter values after restart in the LEVEL-101 module properties (Control Studio → Properties → General).', goto: 'studio' },
        { id: '7009-5a-5', text: 'Step 5. Enable Restore parameter value after restart for the CAS_SP parameter in LEVEL-101 (double-click CAS_SP → CAS_SP Properties).', goto: 'studio' },
        { id: '7009-5a-6', text: 'Step 6. Download the module without uploading any parameters (Save, then Download).', goto: 'studio' },
        { id: '7009-5a-7', text: 'Step 7. Change the on-line value of CAS_SP to 550.', goto: 'studio' },
        { id: '7009-5a-8', text: 'Step 8. Remove power from the controller and reconnect after 30 seconds. Check the real-time value of CAS_SP.', goto: 'hardware' }
      ]
    }
  ]
}
