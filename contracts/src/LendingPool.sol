// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {MockUSD} from "./MockUSD.sol";

contract LendingPool {
    uint256 public constant COLLATERAL_RATIO = 150;
    uint256 public constant LIQUIDATION_THRESHOLD = 120;
    uint256 public constant BORROW_RATE_BPS = 500; // 5% annual
    uint256 public constant DEPOSIT_RATE_BPS = 300; // 3% annual
    uint256 public constant BNB_PRICE_USD = 600;
    uint256 private constant BPS = 10000;
    uint256 private constant SECONDS_PER_YEAR = 365 days;

    MockUSD public mockUSD;

    struct UserPosition {
        uint256 collateralAmount;
        uint256 borrowedAmount;
        uint256 lastInterestTime;
    }

    mapping(address => UserPosition) public positions;

    event CollateralDeposited(address indexed user, uint256 amount);
    event CollateralWithdrawn(address indexed user, uint256 amount);
    event Borrowed(address indexed user, uint256 amount);
    event Repaid(address indexed user, uint256 amount);
    event PoolFunded(address indexed funder, uint256 amount);

    constructor(address _mockUSD) {
        mockUSD = MockUSD(_mockUSD);
    }

    /// @notice Fund the pool with BNB to cover deposit yields
    receive() external payable {
        emit PoolFunded(msg.sender, msg.value);
    }

    function depositCollateral() external payable {
        require(msg.value > 0, "zero deposit");
        UserPosition storage pos = positions[msg.sender];
        _accrueInterest(pos);
        pos.collateralAmount += msg.value;
        emit CollateralDeposited(msg.sender, msg.value);
    }

    function withdrawCollateral(uint256 amount) external {
        UserPosition storage pos = positions[msg.sender];
        _accrueInterest(pos);
        require(pos.collateralAmount >= amount, "insufficient collateral");
        pos.collateralAmount -= amount;
        // Check collateral ratio after withdrawal
        if (pos.borrowedAmount > 0) {
            require(
                _collateralValueUSD(pos.collateralAmount) * 100 >= pos.borrowedAmount * COLLATERAL_RATIO,
                "undercollateralized"
            );
        }
        payable(msg.sender).transfer(amount);
        emit CollateralWithdrawn(msg.sender, amount);
    }

    function borrow(uint256 amount) external {
        require(amount > 0, "zero borrow");
        UserPosition storage pos = positions[msg.sender];
        _accrueInterest(pos);
        uint256 newBorrowed = pos.borrowedAmount + amount;
        require(
            _collateralValueUSD(pos.collateralAmount) * 100 >= newBorrowed * COLLATERAL_RATIO,
            "undercollateralized"
        );
        pos.borrowedAmount = newBorrowed;
        mockUSD.mint(msg.sender, amount);
        emit Borrowed(msg.sender, amount);
    }

    function repay(uint256 amount) external {
        UserPosition storage pos = positions[msg.sender];
        _accrueInterest(pos);
        require(pos.borrowedAmount >= amount, "repay exceeds debt");
        mockUSD.transferFrom(msg.sender, address(this), amount);
        mockUSD.burn(address(this), amount);
        pos.borrowedAmount -= amount;
        emit Repaid(msg.sender, amount);
    }

    function getUserPosition(address user)
        external
        view
        returns (uint256 collateralAmount, uint256 borrowedAmount, uint256 lastInterestTime)
    {
        UserPosition storage pos = positions[user];
        collateralAmount = pos.collateralAmount + _pendingDepositYield(pos);
        borrowedAmount = pos.borrowedAmount + _pendingBorrowInterest(pos);
        lastInterestTime = pos.lastInterestTime;
    }

    function getMaxBorrowAmount(address user) external view returns (uint256) {
        UserPosition storage pos = positions[user];
        uint256 totalCollateral = pos.collateralAmount + _pendingDepositYield(pos);
        uint256 totalDebt = pos.borrowedAmount + _pendingBorrowInterest(pos);
        uint256 maxDebt = (_collateralValueUSD(totalCollateral) * 100) / COLLATERAL_RATIO;
        if (maxDebt <= totalDebt) return 0;
        return maxDebt - totalDebt;
    }

    function healthFactor(address user) external view returns (uint256) {
        UserPosition storage pos = positions[user];
        uint256 totalCollateral = pos.collateralAmount + _pendingDepositYield(pos);
        uint256 totalDebt = pos.borrowedAmount + _pendingBorrowInterest(pos);
        if (totalDebt == 0) return type(uint256).max;
        // Returns health factor scaled by 100 (e.g., 150 = 1.5x)
        return (_collateralValueUSD(totalCollateral) * 100) / totalDebt;
    }

    function _accrueInterest(UserPosition storage pos) internal {
        if (pos.lastInterestTime > 0) {
            uint256 elapsed = block.timestamp - pos.lastInterestTime;
            if (pos.borrowedAmount > 0) {
                uint256 borrowInterest = (pos.borrowedAmount * BORROW_RATE_BPS * elapsed) / (BPS * SECONDS_PER_YEAR);
                pos.borrowedAmount += borrowInterest;
            }
            if (pos.collateralAmount > 0) {
                uint256 depositYield = (pos.collateralAmount * DEPOSIT_RATE_BPS * elapsed) / (BPS * SECONDS_PER_YEAR);
                pos.collateralAmount += depositYield;
            }
        }
        pos.lastInterestTime = block.timestamp;
    }

    function _pendingBorrowInterest(UserPosition storage pos) internal view returns (uint256) {
        if (pos.borrowedAmount == 0 || pos.lastInterestTime == 0) return 0;
        uint256 elapsed = block.timestamp - pos.lastInterestTime;
        return (pos.borrowedAmount * BORROW_RATE_BPS * elapsed) / (BPS * SECONDS_PER_YEAR);
    }

    function _pendingDepositYield(UserPosition storage pos) internal view returns (uint256) {
        if (pos.collateralAmount == 0 || pos.lastInterestTime == 0) return 0;
        uint256 elapsed = block.timestamp - pos.lastInterestTime;
        return (pos.collateralAmount * DEPOSIT_RATE_BPS * elapsed) / (BPS * SECONDS_PER_YEAR);
    }

    function _collateralValueUSD(uint256 collateralAmount) internal pure returns (uint256) {
        // collateralAmount is in wei (18 decimals), BNB_PRICE_USD is whole dollars
        // Result should be in mUSD units (18 decimals)
        return collateralAmount * BNB_PRICE_USD;
    }
}
