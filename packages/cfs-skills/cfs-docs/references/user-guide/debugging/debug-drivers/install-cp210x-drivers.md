---
description: Install the Silicon Labs CP210x USB to UART drivers for SHARC-FX serial output
author: Analog Devices
date: 2026-12-02
---

# Install CP210x USB to UART drivers

SHARC-FX evaluation boards use a Silicon Labs CP210x USB to UART bridge for the serial port. Install the CP210x drivers to view serial output from your application. Without these drivers, your computer doesn't list the serial port on the board.

These drivers are for serial output only. To debug SHARC-FX applications, you also need the [ICE drivers](install-ice-drivers.md).

## Windows

### Download the drivers

1. Go to the [:octicons-link-external-24: Silicon Labs CP210x USB to UART Bridge VCP Drivers](https://www.silabs.com/software-and-tools/usb-to-uart-bridge-vcp-drivers){:target="_blank"} page.
2. Download the **CP210x Universal Windows Driver**. The page lists several Windows packages; this is the current one.
3. Extract the downloaded zip file.

### Before you start

1. Connect the board to your computer using USB.
2. Open Windows **Device Manager** using one of the following methods:

      - Search for **Device Manager** in the **Start** menu.
      - Right-click the **Start** button and select **Device Manager**.
      - Press **Windows + R**, enter `devmgmt.msc`, and press **Enter**.

3. Expand **Other devices**. Before you install the drivers, the board appears as **CP2102N USB to UART Bridge Controller**, with a warning icon. Its **Properties** dialog shows **The drivers for this device are not installed. (Code 28)**.

      ![CP2102N USB to UART Bridge Controller Properties dialog showing Code 28](../images/device-manager-cp210x-no-driver.png)

### Option 1: Install using Device Manager (recommended)

1. Under **Other devices**, right-click **CP2102N USB to UART Bridge Controller** and select **Update driver**.
2. Select **Browse my computer for drivers**.
3. Select **Browse**, and select the extracted `CP210x_Universal_Windows_Driver` folder. Make sure **Include subfolders** is selected.
4. Click **Next**. When installation completes, the wizard displays **Windows has successfully updated your drivers**.

      ![Update Drivers wizard showing Windows has successfully updated your drivers](../images/cp210x-driver-update-success.png)

### Option 2: Install using the Windows CLI (`pnputil`)

1. Open **Command Prompt** or **PowerShell** as Administrator.
2. Go to the extracted `CP210x_Universal_Windows_Driver` folder, and run:

      ```bash
      pnputil /add-driver silabser.inf /install
      ```

3. Confirm that the output includes **Driver package added successfully** and **Driver package installed on device**.

### Verify the serial port

In **Device Manager**, expand **Ports (COM & LPT)**. The board appears as **Silicon Labs CP210x USB to UART Bridge**, followed by its COM port number. Use this COM port in the Serial Monitor.

![Ports (COM & LPT) in Device Manager showing Silicon Labs CP210x USB to UART Bridge (COM6)](../images/device-manager-cp210x-com-port.png)

If the port doesn't appear, select **Action** > **Scan for hardware changes**, or disconnect the board and connect it again.

## Linux

The Linux kernel includes a CP210x driver, so you don't need to download or install one. Silicon Labs recommends the kernel driver over its Linux source package.

1. Connect the board to your computer using USB.
2. Check that the kernel driver detected the board:

      ```bash
      sudo dmesg | grep cp210x
      ```

      The output includes a line such as `cp210x converter now attached to ttyUSB0`. The serial port on the board is `/dev/ttyUSB0`, or the `ttyUSB` number shown in the output.

3. To open the serial port without `sudo`, add your user account to the `dialout` group:

      ```bash
      sudo usermod -aG dialout $USER
      ```

      Sign out and sign in again to apply the group membership.

## Next steps

[Connect your SHARC-FX board](../connect-hardware.md#sharc-fx-adsp-sc835w-with-ice-debugger).
