// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {LendingPool} from "../src/LendingPool.sol";

contract LendingPoolTest is Test {
    MockUSD token;
    LendingPool pool;
    address alice = address(0x2);

    function setUp() public {
        token = new MockUSD();
        pool = new LendingPool(address(token));
        token.setMinter(address(pool));
        vm.deal(alice, 100 ether);
    }

    function test_depositCollateral() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();
        (uint256 collateral,,) = pool.getUserPosition(alice);
        assertEq(collateral, 1 ether);
    }

    function test_depositCollateral_zeroReverts() public {
        vm.prank(alice);
        vm.expectRevert("zero deposit");
        pool.depositCollateral{value: 0}();
    }

    function test_borrow() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();

        // 1 BNB = $600, max borrow at 150% ratio = 400 mUSD
        vm.prank(alice);
        pool.borrow(400e18);

        assertEq(token.balanceOf(alice), 400e18);
        (, uint256 borrowed,) = pool.getUserPosition(alice);
        assertEq(borrowed, 400e18);
    }

    function test_borrow_undercollateralized() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();

        // Try to borrow more than allowed (401 mUSD > 400 max)
        vm.prank(alice);
        vm.expectRevert("undercollateralized");
        pool.borrow(401e18);
    }

    function test_repay() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();
        vm.prank(alice);
        pool.borrow(200e18);

        // Approve and repay
        vm.prank(alice);
        token.approve(address(pool), 200e18);
        vm.prank(alice);
        pool.repay(200e18);

        (, uint256 borrowed,) = pool.getUserPosition(alice);
        assertEq(borrowed, 0);
        assertEq(token.balanceOf(alice), 0);
    }

    function test_withdrawCollateral() public {
        vm.prank(alice);
        pool.depositCollateral{value: 2 ether}();

        uint256 balBefore = alice.balance;
        vm.prank(alice);
        pool.withdrawCollateral(1 ether);
        assertEq(alice.balance, balBefore + 1 ether);

        (uint256 collateral,,) = pool.getUserPosition(alice);
        assertEq(collateral, 1 ether);
    }

    function test_withdrawCollateral_undercollateralized() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();
        vm.prank(alice);
        pool.borrow(300e18);

        // Withdrawing would break collateral ratio
        vm.prank(alice);
        vm.expectRevert("undercollateralized");
        pool.withdrawCollateral(0.5 ether);
    }

    function test_borrowInterestAccrual() public {
        vm.prank(alice);
        pool.depositCollateral{value: 10 ether}();
        vm.prank(alice);
        pool.borrow(1000e18);

        // Warp 1 year
        vm.warp(block.timestamp + 365 days);

        // Borrow interest = 1000 * 5% = 50 mUSD
        (, uint256 borrowed,) = pool.getUserPosition(alice);
        assertEq(borrowed, 1050e18);
    }

    function test_depositYieldAccrual() public {
        // Fund pool with BNB for yields
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(pool).call{value: 10 ether}("");
        require(ok);

        vm.prank(alice);
        pool.depositCollateral{value: 10 ether}();

        // Warp 1 year
        vm.warp(block.timestamp + 365 days);

        // Deposit yield = 10 * 3% = 0.3 BNB
        (uint256 collateral,,) = pool.getUserPosition(alice);
        assertEq(collateral, 10.3 ether);

        // Withdraw all — should get 10.3 BNB
        uint256 balBefore = alice.balance;
        vm.prank(alice);
        pool.withdrawCollateral(collateral);
        assertEq(alice.balance, balBefore + 10.3 ether);
    }

    function test_getMaxBorrowAmount() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();

        // 1 BNB * $600 / 1.5 = 400 mUSD max
        uint256 maxBorrow = pool.getMaxBorrowAmount(alice);
        assertEq(maxBorrow, 400e18);

        vm.prank(alice);
        pool.borrow(200e18);
        maxBorrow = pool.getMaxBorrowAmount(alice);
        assertEq(maxBorrow, 200e18);
    }

    function test_healthFactor() public {
        vm.prank(alice);
        pool.depositCollateral{value: 1 ether}();

        // No debt = max health
        uint256 hf = pool.healthFactor(alice);
        assertEq(hf, type(uint256).max);

        // Borrow 300 mUSD -> health = (1 * 600 * 100) / 300 = 200
        vm.prank(alice);
        pool.borrow(300e18);
        hf = pool.healthFactor(alice);
        assertEq(hf, 200);
    }
}
