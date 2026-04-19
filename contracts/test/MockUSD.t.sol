// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {MockUSD} from "../src/MockUSD.sol";

contract MockUSDTest is Test {
    MockUSD token;
    address owner = address(this);
    address minter = address(0x1);
    address alice = address(0x2);
    address bob = address(0x3);

    function setUp() public {
        token = new MockUSD();
        token.setMinter(minter);
    }

    function test_initialState() public view {
        assertEq(token.name(), "Mock USD");
        assertEq(token.symbol(), "mUSD");
        assertEq(token.decimals(), 18);
        assertEq(token.totalSupply(), 0);
        assertEq(token.owner(), owner);
        assertEq(token.minter(), minter);
    }

    function test_setMinter_onlyOwner() public {
        vm.prank(alice);
        vm.expectRevert("only owner");
        token.setMinter(alice);
    }

    function test_mint() public {
        vm.prank(minter);
        token.mint(alice, 1000e18);
        assertEq(token.balanceOf(alice), 1000e18);
        assertEq(token.totalSupply(), 1000e18);
    }

    function test_mint_anyone() public {
        vm.prank(alice);
        token.mint(alice, 1000e18);
        assertEq(token.balanceOf(alice), 1000e18);
    }

    function test_burn() public {
        vm.prank(minter);
        token.mint(alice, 1000e18);
        vm.prank(minter);
        token.burn(alice, 400e18);
        assertEq(token.balanceOf(alice), 600e18);
        assertEq(token.totalSupply(), 600e18);
    }

    function test_burn_onlyMinter() public {
        vm.prank(alice);
        vm.expectRevert("only minter");
        token.burn(alice, 100e18);
    }

    function test_transfer() public {
        vm.prank(minter);
        token.mint(alice, 1000e18);
        vm.prank(alice);
        token.transfer(bob, 300e18);
        assertEq(token.balanceOf(alice), 700e18);
        assertEq(token.balanceOf(bob), 300e18);
    }

    function test_transfer_insufficientBalance() public {
        vm.prank(alice);
        vm.expectRevert("insufficient balance");
        token.transfer(bob, 1e18);
    }

    function test_approve_and_transferFrom() public {
        vm.prank(minter);
        token.mint(alice, 1000e18);
        vm.prank(alice);
        token.approve(bob, 500e18);
        assertEq(token.allowance(alice, bob), 500e18);

        vm.prank(bob);
        token.transferFrom(alice, bob, 200e18);
        assertEq(token.balanceOf(alice), 800e18);
        assertEq(token.balanceOf(bob), 200e18);
        assertEq(token.allowance(alice, bob), 300e18);
    }

    function test_transferFrom_insufficientAllowance() public {
        vm.prank(minter);
        token.mint(alice, 1000e18);
        vm.prank(bob);
        vm.expectRevert("insufficient allowance");
        token.transferFrom(alice, bob, 100e18);
    }
}
