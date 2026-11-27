// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title PaydayGuard
/// @notice Holds a stablecoin and pays invoices only when policy checks pass.
///         A single `kill()` call stops every further payment. `resume()` is owner-only.
contract PaydayGuard {
    address public owner;
    address public agent;
    IERC20 public immutable token;
    bool public killed;
    uint256 public dailyCap;
    uint256 public maxPayment;

    mapping(address => bool) public allowed;
    mapping(bytes32 => bool) public paid;
    mapping(uint256 => uint256) public spentOnDay;

    event OwnershipTransferred(address indexed previous, address indexed next);
    event AgentSet(address indexed agent);
    event PayeeSet(address indexed payee, bool allowed);
    event CapsSet(uint256 dailyCap, uint256 maxPayment);
    event Killed(address indexed by);
    event Resumed(address indexed by);
    event Paid(
        bytes32 indexed invoiceId,
        address indexed payee,
        uint256 amount,
        uint256 day,
        uint256 spentOnDay
    );

    error NotOwner();
    error NotAuthorized();
    error ZeroAddress();
    error IsKilled();
    error PayeeNotAllowed();
    error AmountZero();
    error ExceedsMaxPayment();
    error ExceedsDailyCap();
    error AlreadyPaid();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address token_, address agent_, uint256 dailyCap_, uint256 maxPayment_) {
        if (token_ == address(0) || agent_ == address(0)) revert ZeroAddress();
        owner = msg.sender;
        agent = agent_;
        token = IERC20(token_);
        dailyCap = dailyCap_;
        maxPayment = maxPayment_;
        emit OwnershipTransferred(address(0), msg.sender);
        emit AgentSet(agent_);
        emit CapsSet(dailyCap_, maxPayment_);
    }

    function dayId(uint256 timestamp) public pure returns (uint256) {
        return timestamp / 1 days;
    }

    function spentToday() external view returns (uint256) {
        return spentOnDay[dayId(block.timestamp)];
    }

    function setOwner(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, next);
        owner = next;
    }

    function setAgent(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        agent = next;
        emit AgentSet(next);
    }

    function setPayee(address payee, bool isAllowed) external onlyOwner {
        if (payee == address(0)) revert ZeroAddress();
        allowed[payee] = isAllowed;
        emit PayeeSet(payee, isAllowed);
    }

    function setCaps(uint256 dailyCap_, uint256 maxPayment_) external onlyOwner {
        dailyCap = dailyCap_;
        maxPayment = maxPayment_;
        emit CapsSet(dailyCap_, maxPayment_);
    }

    /// @notice Immediate halt. Owner or agent may call it. Payments cannot resume from the agent key.
    function kill() external {
        if (msg.sender != owner && msg.sender != agent) revert NotAuthorized();
        killed = true;
        emit Killed(msg.sender);
    }

    function resume() external onlyOwner {
        killed = false;
        emit Resumed(msg.sender);
    }

    function pay(address payee, uint256 amount, bytes32 invoiceId)
        external
        returns (uint256 day, uint256 spent)
    {
        if (msg.sender != agent) revert NotAuthorized();
        if (killed) revert IsKilled();
        if (payee == address(0)) revert ZeroAddress();
        if (!allowed[payee]) revert PayeeNotAllowed();
        if (amount == 0) revert AmountZero();
        if (amount > maxPayment) revert ExceedsMaxPayment();
        if (paid[invoiceId]) revert AlreadyPaid();

        day = dayId(block.timestamp);
        spent = spentOnDay[day] + amount;
        if (spent > dailyCap) revert ExceedsDailyCap();

        paid[invoiceId] = true;
        spentOnDay[day] = spent;
        if (!token.transfer(payee, amount)) revert TransferFailed();
        emit Paid(invoiceId, payee, amount, day, spent);
    }

    function recover(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        if (!token.transfer(to, amount)) revert TransferFailed();
    }
}
