// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console} from "forge-std/Script.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {LendingPool} from "../src/LendingPool.sol";

contract DeployScript is Script {
    function run() external {
        vm.startBroadcast();

        MockUSD mockUSD = new MockUSD();
        console.log("MockUSD deployed at:", address(mockUSD));

        LendingPool pool = new LendingPool(address(mockUSD));
        console.log("LendingPool deployed at:", address(pool));

        mockUSD.setMinter(address(pool));
        console.log("Minter set to LendingPool");

        vm.stopBroadcast();
    }
}
