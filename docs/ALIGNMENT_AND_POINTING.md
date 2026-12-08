# Alignment and Pointing Guide

## Purpose

Eye on the Sky calculates where celestial objects are. It does not know where the telescope is physically pointed. The user establishes a reference and tells the app what that reference is.

The application supports two reference modes. Neither uses the phone's compass, gyroscope, camera, device orientation, or AR.

## Before using either mode

The app assumes a level alt-azimuth mount. A Dobsonian base should be reasonably level so its azimuth and altitude movements correspond to the local horizon coordinate system. This is especially important for relative object-to-object movements.

The app uses the saved observing location and the selected instant to calculate sky positions. An incorrect location or time zone can make the displayed positions inaccurate.

## Mode A — True North reference

Use this mode when the user has independently established True North at the observing site.

1. Establish True North using a trusted external method. If using a magnetic compass, account for local magnetic declination.
2. In Eye on the Sky, choose **True North** as the pointing reference.
3. Select an observing target.
4. Follow the target's absolute azimuth and altitude instruction.

Azimuth convention:

- 0° = North
- 90° = East
- 180° = South
- 270° = West

Example: **“From North, rotate the base 78° toward East. Set the tube 42° up.”** Targets west of the North–South line are given toward West (for example, azimuth 300° is “60° toward West”). The detail view also shows the signed turn from North (+ East, − West) and the raw AZ/ALT.

This mode does not require the user to select a sky object as the starting reference. It assumes the physical North direction is correctly known.

## Mode B — Celestial-object reference

Use this mode when it is easier to identify a bright object than to establish True North precisely.

1. Open **Telescope pointing** (from the home screen or an object's details) and look at **Option 2: A bright object in the sky**.
2. Choose one of the app's recommended bright objects. Recommendations are recognizable objects above the horizon at the actual current time:

   - the Moon;
   - the planets of magnitude 4.0 or brighter;
   - the brightest naked-eye catalog stars, magnitude 4.0 or brighter.

   The ones at least 15° up come first, brightest first. Lower ones follow, marked “Low in the sky”. At most 8 are shown. Deep-sky objects and constellation guide stars are never offered, and the Sun is never eligible. Choosing an object only selects it; it does not make it the reference.
3. Physically point the telescope at the chosen object and center it in the eyepiece.
4. Tap **It’s centred — use … as my reference** to confirm.
5. Select the desired target. The app calculates how far to move each Dobsonian axis from the confirmed reference direction.

Example: **“From your Vega reference, rotate the base 24° toward East. Raise the tube 8°.”**

### The reference is a fixed mechanical direction

When you confirm, the app calculates the reference object's azimuth and altitude at that exact moment and stores those two numbers. They describe where the telescope is physically pointing. The app does **not** reset them to AZ 0° or ALT 0°.

After that, the stored numbers never change on their own. The object itself slowly drifts across the sky, but the telescope stays where you left it, so the app keeps measuring from the captured direction rather than following the object. Only a new confirmation replaces the stored direction.

For each target, the app calculates the target's azimuth and altitude at the selected time and compares them with the stored reference direction:

- `deltaAz` is the shortest signed azimuth-axis movement. Positive means toward increasing azimuth (East); negative means toward decreasing azimuth (West).
- `deltaAlt` is the target altitude minus the reference altitude. Positive means raise the tube; negative means lower it.

These are two separate mount-axis movements, not a single straight-line angular separation across the sky. An exact 180° azimuth difference is reported as −180° (toward West) and described as a half turn either way round.

The details always show the signed ΔAZ and ΔALT, the plain-language instruction, the target's absolute AZ/ALT, and the stored reference direction. **Copy directions** copies all of this as text.

### Hopping from one object to another

The reference is not permanently fixed to the first object for the whole night.

After finding a target:

1. Physically center the target in the eyepiece.
2. In the target's details, tap **I’m on this object — use as my reference**. This is offered only while the object is above the horizon at the actual current time.
3. Select the next target and follow the newly calculated relative movements.

Each confirmation captures a new fixed reference direction: the target's azimuth and altitude at the actual moment you tap, never at a future time chosen on the scrubber. The time selection then returns to **Now**, so the stored direction and the screen share one time basis.

This is an explicit user action. The app must never infer that the telescope reached a target.

## Time changes and reference validity

- The reference direction is captured once, at the confirmation instant, and stays fixed.
- Moving the time scrubber recalculates the target only. Future-time results are planned movements from the captured reference direction for that future instant; they are not a live readout for the current moment, and they are labelled as a plan.
- An object can be confirmed as the reference only while it is above the horizon at the actual confirmation time. A target below the horizon at the selected time gets no directions.
- The user remains responsible for the telescope's position. If the telescope is moved, including to re-center or follow the reference object, the user should confirm a reference again. The app cannot see the telescope or know whether it has moved.
- Changing the saved observing location clears the active object reference.
- A full page reload clears the active reference. The user must establish it again.
- Merely viewing the dashboard or weather does not require an alignment reference. The user chooses a reference when starting to observe.

## Hand-scale aiming

Held out at arm's length, a closed fist covers about 10° of sky and a spread hand about 20°. The details and Help mention this as a rough aid for a first aim. It is not a measurement and does not replace the coordinate instructions.

## What the app must not claim

- It does not auto-align a telescope.
- It does not detect stars or planets through the phone camera.
- It does not read a phone compass or device orientation.
- It does not track telescope movement or confirm that an object is centered.
- It does not control motors or provide GoTo functionality.

The app provides calculated coordinates and clear manual movement guidance from a reference the user has explicitly confirmed.
