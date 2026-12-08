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

Example: **“From North, rotate the base 78° toward East. Set the tube 42° up.”**

This mode does not require the user to select a sky object as the starting reference. It assumes the physical North direction is correctly known.

## Mode B — Celestial-object reference

Use this mode when it is easier to identify a bright object than to establish True North precisely.

1. Open the observing setup and choose **Use a sky object**.
2. Choose one of the app's recommended bright objects. Recommendations should be recognizable naked-eye objects above the horizon, ranked by practical visibility. They may include planets, the Moon, and bright catalog stars. The Sun is never eligible.
3. Physically point the telescope at the chosen object and center it in the eyepiece.
4. Tap **Use this object as my reference** to confirm.
5. Select the desired target. The app calculates how far to move each Dobsonian axis from the confirmed reference.

Example: **“From Vega, rotate the base 24° toward East. Raise the tube 8°.”**

The reference object keeps its real calculated sky coordinates; the app does **not** reset that object to AZ 0° or ALT 0°. The calculation is based on the object's and target's local azimuth and altitude at the same location and selected instant:

- `deltaAz` is the shortest signed azimuth-axis movement. Positive means toward increasing azimuth (East); negative means toward decreasing azimuth (West).
- `deltaAlt` is the target altitude minus the reference altitude. Positive means raise the tube; negative means lower it.

These are two separate mount-axis movements, not a single straight-line angular separation across the sky.

### Hopping from one object to another

The reference is not permanently fixed to the first object for the whole night.

After finding a target:

1. Physically center the target in the eyepiece.
2. Tap **I'm on this object — use as my reference**.
3. Select the next target and follow the newly calculated relative movements.

This is an explicit user action. The app must never infer that the telescope reached a target.

## Time changes and reference validity

- The reference and target positions must be calculated for the same selected instant.
- Moving the time scrubber recalculates both positions. Future-time offsets are planning values for that future instant; they are not a live readout for the current moment.
- The object reference must be above the horizon at the selected instant. Otherwise relative directions are unavailable until the user selects a suitable reference.
- The user remains responsible for keeping or re-centering the reference object in the eyepiece. The app cannot see the telescope or know whether the user is tracking the object.
- Changing the saved observing location clears the active object reference.
- A full page reload clears the active reference. The user must establish it again.
- Merely viewing the dashboard or weather does not require an alignment reference. The user chooses a reference when starting to observe.

## What the app must not claim

- It does not auto-align a telescope.
- It does not detect stars or planets through the phone camera.
- It does not read a phone compass or device orientation.
- It does not track telescope movement or confirm that an object is centered.
- It does not control motors or provide GoTo functionality.

The app provides calculated coordinates and clear manual movement guidance from a reference the user has explicitly confirmed.
