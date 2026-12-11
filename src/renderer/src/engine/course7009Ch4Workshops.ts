import type { WModule } from './workshops'

// Course 7009 (DeltaV Implementation I using DeltaV Operate, v15.LTS Rev 1), Module 4: Configuring DeltaV Alarms, PDF pages 162..224.

export const COURSE_7009_CHAPTER4: WModule = {
  module: '7009 · Ch 4 Configuring DeltaV Alarms',
  workshops: [
    {
      id: '7009-ch4-reading',
      title: 'Configuring DeltaV Alarms (reading), pp 162 to 164, 169 to 172, 182 to 195, 199 to 205, 209 to 214 and 223 to 224',
      objective: 'Define basic and detailed alarm characteristics, partial download behavior, analog output and input control modules, Data Entry / Fill / Visibility Experts, Tanks1 dynamo, ALARMS[1]-[5], Event Chronicle, and ISA-18.2 Alarm Help (Module 4 objectives, p 163).',
      note: 'Reference material from Course 7009 Module 4. Tick each item after reviewing the concepts and locating the matching views in DeltaV Explorer, Control Studio, DeltaV Operate and Process History View.',
      steps: [
        {
          id: '7009-4r-1',
          text: 'Parameter Download Behavior (pp 169–170): Module Properties > General defines partial download behavior for user-defined parameters (CAS_SP: DB 0, On-line 555) and critical block parameters (MODE.TARGET, PV, SP, SP_WRK, OUT: DB CAS, On-line AUTO). Preserve critical block values → AUTO / 0; Preserve user-defined and critical block values → AUTO / 555; Use configured values → CAS / 0.',
          goto: 'studio'
        },
        {
          id: '7009-4r-2',
          text: 'DeltaV Alarms (pp 171–172): Module Templates may include pre-assigned alarms; open in Control Studio via File → Open → LI-101 or right-click a function block → Assign Alarm. A DeltaV alarm is a Boolean evaluation of a pre-defined process state (e.g. LI-101/AI1/PV > 950) specific to a module (LI-101/HI_ALM.A_CV).',
          goto: 'studio'
        },
        {
          id: '7009-4r-3',
          text: 'DeltaV Alarm Priorities & Ranking (pp 182–184): up to 12 alarm priority levels (4 lowest to 15 highest) plus LOG (3). Defaults: CRITICAL (15), WARNING (11), ADVISORY (7), LOG (3). Ranking order: (1) Unacknowledged > Acknowledged, (2) Active > Inactive, (3) Higher numeric Priority, (4) Newer timestamp > Older timestamp.',
          goto: 'alarms'
        },
        {
          id: '7009-4r-4',
          text: 'DeltaV Alarm Summary & Priority Properties (pp 185–188): Alarm List Display columns include Ack, Time In, Unit, Module/Param, Description, Alarm, Help, Message, Priority, Area, Category, Classification, Module, Node, Param, Part of, Time Last and Zone. Configure priorities at System Configuration → Setup → Alarm Preferences → Alarm Priorities → Properties.',
          goto: 'alarms'
        },
        {
          id: '7009-4r-5',
          text: 'DeltaV Alarm Types & Shelving (pp 189–193): System Configuration → Setup → Alarm Preferences → Alarm Types → Properties (up to 255 types; %P1/%P2 parameters; Alarm shelving Timeout > 0 enables operator suppression with reason). F_Float codes: Discrete Device 1, Comm Error 2, Open Circuit 3, I/O Failure 4, Float Error 5, Over Range 6, Under Range 7, Statistical 8, New 9, Any 10, CFN 11, COS 12, High High 13, Low Low 14, ROC 15, High 16, Low 17, Deviation 18, Adapt 254, Inspect 255.',
          goto: 'explorer'
        },
        {
          id: '7009-4r-6',
          text: 'DeltaV Alarm Parameter Fields & ALARMS[1]-[5] (pp 194–195, 199–200): Module/Alarm.Format_Field (e.g. LI-101/HI_ALM.A_CV): CUALM (R, OK/HIGH, 0/16), LAALM (R, OK/HIGH, 0/16), CV (same as LAALM), NALM (R/W, NO/YES, 0/1), PRI (R/W, CRITICAL..LOG, 15..3), ENAB (R/W, NO/YES, 0/1). ALARMS[1] displays the highest-ranked active alarm on a module (cannot be browsed); A_ATTR displays the alarm name.',
          goto: 'builder'
        },
        {
          id: '7009-4r-7',
          text: 'Workstation Alarm Consolidation & Alarms by Plant Area (pp 201–203): each workstation maintains 250 prioritized alarms for THISUSER based on the intersection of (1) Plant Areas in the workstation Alarms and Events subsystem and (2) Plant Areas where the current user holds write privileges.',
          goto: 'explorer'
        },
        {
          id: '7009-4r-8',
          text: 'DeltaV Event Chronicle (pp 204–205): controller-timestamped journal of system, process and user events for a workstation and its areas. Accessed via Process History View in DeltaV Operate; configured on Alarms And Events Properties (Enable Event Chronicle, System SOE Collector, Name, Description).',
          goto: 'journal'
        },
        {
          id: '7009-4r-9',
          text: 'Optional — ISA-18.2 Alarm Help (pp 209–214): in-context operator response & knowledge capture tool. Requires Edit and Download privileges to modify from Operate (writes to configuration DB and requires download). Three 500-char text fields backed by named sets dv_alm_help_text (1 Recommended action, 2 Probable cause, 3 Design information), dv_alm_ttr (10, 30, 255), and dv_alm_coi (0 Undetermined, 1 Minor, 2 Serious, 3 Severe).',
          goto: 'explorer'
        }
      ]
    },
    {
      id: '7009-ch4-level101',
      title: 'Workshop – Creating LEVEL-101 (pp 165 to 168)',
      objective: 'Create control module LEVEL-101 for simulating level in Tank101, configure AO1 (LY-1, 0–1000 gal, SP limits 0–1000), wire Floating Point input parameter CAS_SP to CAS_IN, assign, save, and download.',
      note: 'In DeltaV Explorer right-click PLANT_AREA_A > New > Control Module..., name it LEVEL-101, and open it in Control Studio. Drag Analog Output from the IO palette onto the diagram, set IO_OUT = LY-1 (or LY-1C on CHARM I/O), PV_SCALE = 0–1000 gal, SP_HI_LIM = 1000, SP_LO_LIM = 0. Drag Input Parameter from Special Items, name it CAS_SP (Floating Point), click/drag CAS_SP.OUT pin to Cas_In on AO1 to wire them, Assign To Node (CTLR), open Properties, Save, and Download (Yes → Close).',
      steps: [
        { id: '7009-4a-1', text: 'Step 1. Create module LEVEL-101 in PLANT_AREA_A and drag and drop an Analog Output function block (AO1) from the IO palette.', goto: 'explorer' },
        { id: '7009-4a-2a', text: 'Step 2a. Modify IO_OUT to LY-1 (or LY-1C).', goto: 'studio' },
        { id: '7009-4a-2b', text: 'Step 2b. Modify PV_SCALE to 0–1000 gal.', goto: 'studio' },
        { id: '7009-4a-2c', text: 'Step 2c. Modify SP_HI_LIM to 1000.', goto: 'studio' },
        { id: '7009-4a-2d', text: 'Step 2d. Modify SP_LO_LIM to 0.', goto: 'studio' },
        { id: '7009-4a-3', text: 'Step 3. Drag and drop an Input Parameter from the Special Items palette and name it CAS_SP (Floating Point).', goto: 'studio' },
        { id: '7009-4a-4', text: 'Step 4. Connect the CAS_SP parameter to CAS_IN (Cas_In) on the AO function block.', goto: 'studio' },
        { id: '7009-4a-5', text: 'Step 5. Click Assign To Node to assign LEVEL-101 to your controller.', goto: 'studio' },
        { id: '7009-4a-6', text: 'Step 6. Click Properties to inspect/modify module properties and click Save to save.', goto: 'studio' },
        { id: '7009-4a-7', text: 'Step 7. Click Download to download LEVEL-101 to the controller.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch4-li101',
      title: 'Workshop – Creating LI-101 (pp 173 to 175)',
      objective: 'Create Analog Input module LI-101 from the ANALOG template to monitor Tank101 level (LT-1, 0–1000 gal) and configure HI_ALM (950) and LO_ALM (100).',
      note: 'In DeltaV Explorer expand Library > ModuleTemplates > Monitoring, drag ANALOG onto PLANT_AREA_A, right-click > Rename to LI-101, and open in Control Studio. Set IO_IN = LT-1 (or LT-1C), OUT_SCALE = 0–1000 gal, enable HI_ALM = 950 and LO_ALM = 100 (in Parameter View, Alarm View, or right-click AI1 > Assign Alarm), Assign To Node (CTLR), set Properties > Displays > Primary control = TANK101, Save, and Download (Yes → Close).',
      steps: [
        { id: '7009-4b-1', text: 'Step 1. Using DeltaV Explorer, drag and drop the Monitoring - ANALOG module template from the Library to PLANT_AREA_A.', goto: 'explorer' },
        { id: '7009-4b-2', text: 'Step 2. Rename the module LI-101.', goto: 'explorer' },
        { id: '7009-4b-3', text: 'Step 3. Launch Control Studio on LI-101.', goto: 'explorer' },
        { id: '7009-4b-3a', text: 'Step 3a. Modify IO_IN to use LT-1 (or LT-1C).', goto: 'studio' },
        { id: '7009-4b-3b', text: 'Step 3b. Modify OUT_SCALE to 0–1000 gal.', goto: 'studio' },
        { id: '7009-4b-3c', text: 'Step 3c. Enable HI_ALM and modify the limit to 950.', goto: 'studio' },
        { id: '7009-4b-3d', text: 'Step 3d. Enable LO_ALM and modify the limit to 100.', goto: 'studio' },
        { id: '7009-4b-3e', text: 'Step 3e. Assign to the controller and modify the Primary Display to TANK101.', goto: 'studio' },
        { id: '7009-4b-3f', text: 'Step 3f. Save the module.', goto: 'studio' },
        { id: '7009-4b-3g', text: 'Step 3g. Download the module to the controller.', goto: 'studio' }
      ]
    },
    {
      id: '7009-ch4-tank101',
      title: 'Workshop – Adding LI-101 & LEVEL-101 to Tank101 (pp 176 to 181)',
      objective: 'Add LI-101/AI1/PV and LEVEL-101/CAS_SP datalinks (with Data Entry Expert 0–1000), a Tank dynamo from Tanks1, and a Fill Expert rectangle to Tank101, then verify closed-loop level simulation in Run.',
      note: 'Open DeltaV Operate (Configure) and open Tank101. Stamp DVSYS.LI-101/AI1/PV.F_CV and DVSYS.LEVEL-101/CAS_SP.F_CV (Data Entry = None). With LEVEL-101/CAS_SP selected, click Data Entry Expert (⌨) on DeltaV_Toolbox → Numeric/Alpha → Numeric Entry → uncheck Fetch Limits from the Data Source → Low = 0, High = 1000 → OK. Modify datalink color via Toolbox Color (🎨). Expand Dynamo Sets > Tanks1 (or double-click Tanks1) and drag Tank1 onto Tank101. Click Rectangle on DeltaV_Toolbox, place it on the tank, right-click > Color..., then click Fill Expert (▤) on DeltaV_Toolbox → Data Source = DVSYS.LI-101/AI1/PV.F_CV → check Vertical and Fetch Limits from Data Source → OK. Save Tank101, close all pictures/dynamo sets, switch to Run, open Tank101, and write LEVEL-101/CAS_SP to verify LI-101 follows.',
      steps: [
        { id: '7009-4c-1', text: 'Step 1. Launch DeltaV Operate (Configure) and open the Tank101 display.', goto: 'builder' },
        { id: '7009-4c-2', text: 'Step 2. Use the Datalink Stamper to add the datalink LI-101/AI1/PV.F_CV.', goto: 'builder' },
        { id: '7009-4c-3', text: 'Steps 3–4. Add another datalink for LEVEL-101/CAS_SP.F_CV with Data Entry left set to None and click OK.', goto: 'builder' },
        { id: '7009-4c-5', text: 'Step 5. Click the Data Entry Expert button on DeltaV_Toolbox with the LEVEL-101/CAS_SP datalink selected.', goto: 'builder' },
        { id: '7009-4c-6', text: 'Step 6. On the Numeric/Alpha tab, select Numeric Entry, uncheck Fetch Limits from the Data Source, set limits to 0 and 1000, and click OK.', goto: 'builder' },
        { id: '7009-4c-7', text: 'Step 7. Modify the color of the datalink (Toolbox Color or View → Color Selections).', goto: 'builder' },
        { id: '7009-4c-8', text: 'Step 8. Add a Tank from the dynamo set Tanks1.', goto: 'builder' },
        { id: '7009-4c-9', text: 'Step 9. Add a rectangle to the picture by clicking the Rectangle button on DeltaV_Toolbox.', goto: 'builder' },
        { id: '7009-4c-10', text: 'Step 10. Right-click on the rectangle, select Color..., and choose a foreground / background color.', goto: 'builder' },
        { id: '7009-4c-11', text: 'Step 11. With the rectangle selected, click the Fill Expert button on DeltaV_Toolbox.', goto: 'builder' },
        { id: '7009-4c-12', text: 'Step 12. Modify the Data Source to point to module LI-101 and parameter PV (DVSYS.LI-101/AI1/PV.F_CV).', goto: 'builder' },
        { id: '7009-4c-13', text: 'Step 13. Check Vertical Direction and Fetch Limits from Data Source, then click OK.', goto: 'builder' },
        { id: '7009-4c-14', text: 'Step 14. Save the picture and close all pictures and dynamo sets.', goto: 'builder' },
        { id: '7009-4c-15', text: 'Step 15. Run the DeltaV Operate application and open Tank101.', goto: 'builder' },
        { id: '7009-4c-16', text: 'Step 16. Verify LEVEL-101 output manipulates LI-101 input in Run.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch4-alarmlinks',
      title: 'Workshop – Adding Alarm Datalinks (pp 196 to 198)',
      objective: 'Add LI-101/HI_ALM.A_CV and LI-101/LO_ALM.A_CV datalinks to Tank101 and verify HIGH and LOW alarm operation and acknowledgment.',
      note: 'Open Tank101 in DeltaV Operate (Configure), stamp DVSYS.LI-101/HI_ALM.A_CV and DVSYS.LI-101/LO_ALM.A_CV, File > Save, and File > Close. Switch to Run, open Tank101, write LEVEL-101/CAS_SP above 950 (HIGH alarm) and at/below 100 (LOW alarm), and acknowledge both alarms from the Alarm Banner (Ack Page or double-click the alarm tile).',
      steps: [
        { id: '7009-4d-1', text: 'Step 1. Launch DeltaV Operate (Configure) and open the Tank101 display.', goto: 'builder' },
        { id: '7009-4d-2a', text: 'Step 2a. Add datalink LI-101/HI_ALM.A_CV.', goto: 'builder' },
        { id: '7009-4d-2b', text: 'Step 2b. Add datalink LI-101/LO_ALM.A_CV.', goto: 'builder' },
        { id: '7009-4d-3', text: 'Step 3. Save and close the display.', goto: 'builder' },
        { id: '7009-4d-4', text: 'Step 4. Run the DeltaV Operate application.', goto: 'builder' },
        { id: '7009-4d-5', text: 'Step 5. Verify that LI-101 HIGH and LOW alarms function properly and acknowledge them on the alarm banner.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch4-alarms1',
      title: 'Workshop – ALARMS[1] Parameter (pp 206 to 208)',
      objective: 'Replace individual alarm datalinks with LI-101/ALARMS[1].A_LAALM conditioned by the Visibility Expert, and verify alarm logging in the Event Chronicle.',
      note: 'Open Tank101 in Configure, delete the HI_ALM and LO_ALM datalinks, stamp DVSYS.LI-101/ALARMS[1].A_LAALM, click Visibility Expert (👁) on DeltaV_Toolbox, set Data Source = LI-101/ALARMS[1].F_LAALM and visible when > 0, click OK, and Save Tank101. Switch to Run, raise an LI-101 alarm to verify ALARMS[1].A_LAALM visibility, enable & download the Event Chronicle (Explorer: PROPLUS > Alarms And Events > Properties, or Process History View panel), raise an LI-101 alarm, and verify it is logged in Process History View (🕘).',
      steps: [
        { id: '7009-4e-1', text: 'Step 1. Launch DeltaV Operate (Configure) and open the Tank101 display.', goto: 'builder' },
        { id: '7009-4e-2', text: 'Step 2. Delete the HI_ALM and LO_ALM data links on the display.', goto: 'builder' },
        { id: '7009-4e-3', text: 'Step 3. Add the Data Link LI-101/ALARMS[1].A_LAALM.', goto: 'builder' },
        { id: '7009-4e-4', text: 'Step 4. Select the alarm datalink and click the Visibility Expert button on DeltaV_Toolbox.', goto: 'builder' },
        { id: '7009-4e-5', text: 'Step 5. Set the Data Source to LI-101/ALARMS[1].F_LAALM.', goto: 'builder' },
        { id: '7009-4e-6', text: 'Steps 6–7. Set the condition so that the datalink is visible only when an alarm is active (value > 0) and close dialogs.', goto: 'builder' },
        { id: '7009-4e-8', text: 'Step 8. Save the Tank101 display.', goto: 'builder' },
        { id: '7009-4e-9', text: 'Step 9. Run the DeltaV Operate application.', goto: 'builder' },
        { id: '7009-4e-10', text: 'Step 10. Verify that LI-101/ALARMS[1].A_LAALM functions properly when an alarm is active.', goto: 'builder' },
        { id: '7009-4e-11', text: 'Step 11. Verify that the Event Chronicle (Process History View) is enabled, downloaded, and logging LI-101 alarms and events.', goto: 'journal' }
      ]
    },
    {
      id: '7009-ch4-opt-help',
      title: 'Optional Workshop – Creating & Viewing Alarm Help (pp 215 to 218)',
      objective: 'Configure and download ISA-18.2 Alarm Help on LI-101/HI_ALM in DeltaV Explorer, view it from the LI-101 faceplate in Run, and modify/save/download Alarm Help from DeltaV Operate.',
      note: 'In DeltaV Explorer select PLANT_AREA_A > LI-101, right-click HI_ALM in Configured Alarms > Properties: on General set Functional Classification = Environmental Protection and check Enable alarm help; on Alarm Help set Recommended Action = "Set LEVEL-101/SP < HI_ALM limit", Time to respond = "Less than 10 minutes", Consequence = "Serious" → OK. Right-click LI-101 > Download > Control Module... (Yes → Close), then right-click Physical Network > Control Network > PROPLUS > Download ▸ Alarm Help... (Yes → Close). In Operate (Run), raise LEVEL-101 > 950, click LI-101 in the Alarm Banner, click Alarm Help on the LI-101 faceplate, click Modify Alarm Help, fill in Probable Cause and Design Information, click Save, and click Download.',
      steps: [
        { id: '7009-4f-1', text: 'Steps 1–4. In DeltaV Explorer select PLANT_AREA_A → LI-101, right-click HI_ALM → Properties, set Functional Classification = Environmental Protection, check Enable alarm help, set Recommended Action = "Set LEVEL-101/SP < HI_ALM limit", Time to respond = Less than 10 minutes, Consequence = Serious, and click OK.', goto: 'explorer' },
        { id: '7009-4f-2', text: 'Step 5. Download LI-101.', goto: 'explorer' },
        { id: '7009-4f-3', text: 'Step 6. Download Alarm Help under your Workstation (PROPLUS → Download ▸ Alarm Help...).', goto: 'explorer' },
        { id: '7009-4f-4', text: 'Steps 7–10. In DeltaV Operate (Run), adjust LEVEL-101 above 950, click LI-101 in the alarm banner, and click Alarm Help on the faceplate of LI-101.', goto: 'builder' },
        { id: '7009-4f-5', text: 'Steps 11–15. Click Modify Alarm Help, enter text in Probable Cause and Design Information, click Save, click Download, and verify your new text appears on the Alarm Help faceplate.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch4-opt-unsafe',
      title: 'Optional Workshop – Unsafe Practice Alarm (pp 219 to 220)',
      objective: 'Create and deploy a custom ADVISORY alarm type ("Unsafe Practice") and a custom condition alarm on LI-101 that trips when LI-101 > 900 gal and XV-101 is closed for more than 20 seconds.',
      note: 'In DeltaV Explorer expand System Configuration > Setup > Alarm Types, click New Alarm Type... (e.g. Name UNSAFE_PRACTICE, Priority ADVISORY, Message Template "Unsafe Practice: Tank high with XV-101 closed"), click OK, then click Download Changed Setup Data.... Next, open LI-101 in Control Studio (click Close On-Line View first if On-Line), select Alarm View, right-click the alarm table > New Custom Alarm... (or Explorer > Setup > Condition Alarms > New Condition Alarm...) with Host LI-101, Condition 1 \'//LI-101/AI1/PV\' > 900, Condition 2 \'//XV-101/DI1/PV_D\' = 0, and Delay 20 s. Set XV-101 = 0 and LEVEL-101 > 900 for >20 s to trip the advisory alarm.',
      steps: [
        { id: '7009-4g-1', text: 'Hint 1. Create a new ADVISORY custom alarm type (e.g. UNSAFE_PRACTICE) in Explorer → Setup → Alarm Types and Download Changed Setup Data.', goto: 'explorer' },
        { id: '7009-4g-2', text: 'Hints 2–3. Create a custom condition alarm on LI-101 (right-click Alarm View in LI-101 Control Studio or Setup → Condition Alarms) for LI-101 > 900 gal AND XV-101 closed (= 0) for > 20 seconds.', goto: 'studio' },
        { id: '7009-4g-3', text: 'Verify in Operate / Process History View: hold LI-101 > 900 gal with XV-101 closed for > 20 seconds so the Unsafe Practice advisory alarm activates.', goto: 'builder' }
      ]
    },
    {
      id: '7009-ch4-opt-ti101',
      title: 'Optional Workshop – Creating TI-101 (pp 221 to 222)',
      objective: 'Enable C01/CH05 or CHM1-05 as TT-1, create Analog Input module TI-101 (0–100 °F, HI_ALM = 80 °F), add TI-101 to Tank101, and test tripping the high alarm.',
      note: 'In DeltaV Explorer enable C01/CH05 (or CIOC CHM1-05 as Analog Input 4-20mA) with Device Tag TT-1, then right-click Control Network > Download > Control Network... so the controller gets the new channel (the blue download triangle on CTLR clears). Drag Library > ModuleTemplates > Monitoring > ANALOG to PLANT_AREA_A, rename to TI-101, open in Control Studio, set IO_IN = TT-1, OUT_SCALE = 0–100 °F, enable HI_ALM = 80, Assign To Node (CTLR), Save, and Download. Add TI-101/AI1/PV.F_CV and TI-101/HI_ALM.A_CV (or TI-101/ALARMS[1].A_LAALM) to Tank101 and Save. In Diagnostics (Physical Network > Traditional I/O), set Simulated signal on TT-1 above 80 to trip TI-101 HI_ALM.',
      steps: [
        { id: '7009-4h-1', text: 'Hint 1. Enable C01/CH05 or CHM1-05 as Device Tag TT-1, then Download > Control Network to clear the blue triangle.', goto: 'explorer' },
        { id: '7009-4h-2', text: 'Hints 2–3. Copy the ANALOG template to PLANT_AREA_A, rename TI-101, set IO_IN = TT-1, OUT_SCALE = 0–100 °F, HI_ALM = 80, assign to CTLR, save, and download.', goto: 'studio' },
        { id: '7009-4h-3', text: 'Hint 4. Update Tank101 to include TI-101 PV and alarm information, and save Tank101.', goto: 'builder' },
        { id: '7009-4h-4', text: 'Hint 5. Drive TT-1 above 80 °F and trip TI-101 high alarm.', goto: 'hardware' }
      ]
    }
  ]
}
