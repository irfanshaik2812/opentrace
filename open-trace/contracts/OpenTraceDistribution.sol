// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title OpenTraceDistribution
 * @notice Enforces off-chain approved open-source contribution payouts using deterministic manifest commitments.
 * @dev Separates off-chain scoring/approval from on-chain escrow custody and duplicate-safe disbursement.
 */
contract OpenTraceDistribution is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant ORGANISER_ROLE = keccak256("ORGANISER_ROLE");

    enum DistributionState {
        NONE,
        CREATED,
        FUNDED,
        APPROVED,
        EXECUTING,
        COMPLETED,
        CANCELLED
    }

    struct Distribution {
        bytes32 distributionId;
        bytes32 manifestHash;
        address organiser;
        address token;
        uint256 version;
        uint256 totalAmount;
        uint256 fundedAmount;
        uint256 distributedAmount;
        DistributionState state;
        uint256 createdAt;
        uint256 approvedAt;
    }

    mapping(bytes32 => Distribution) private _distributions;
    mapping(bytes32 => mapping(address => bool)) private _recipientPaid;
    mapping(bytes32 => mapping(address => uint256)) private _recipientAmountPaid;
    mapping(bytes32 => mapping(uint256 => bool)) private _batchExecuted;
    mapping(bytes32 => mapping(uint256 => bool)) private _versionUsed;

    event DistributionCreated(
        bytes32 indexed distributionId,
        bytes32 indexed manifestHash,
        address indexed organiser,
        address token,
        uint256 totalAmount,
        uint256 version
    );
    event DistributionFunded(bytes32 indexed distributionId, address indexed funder, uint256 amount);
    event DistributionApproved(bytes32 indexed distributionId, bytes32 manifestHash, address indexed approver);
    event RecipientPaid(bytes32 indexed distributionId, address indexed recipient, uint256 amount, uint256 batchIndex);
    event DistributionCompleted(bytes32 indexed distributionId, uint256 totalDistributed);
    event DistributionCancelled(bytes32 indexed distributionId, address indexed cancelledBy);
    event UnusedFundsRefunded(bytes32 indexed distributionId, address indexed to, uint256 amount);

    error DistributionAlreadyExists();
    error DistributionNotFound();
    error InvalidState(DistributionState expected, DistributionState actual);
    error InvalidAddress();
    error InvalidAmount();
    error LengthMismatch();
    error InsufficientEscrowBalance(uint256 required, uint256 available);
    error TotalExceedsApprovedAmount(uint256 attempted, uint256 remaining);
    error BatchAlreadyExecuted(uint256 batchIndex);
    error RecipientAlreadyPaid(address recipient);
    error VersionAlreadyUsed(uint256 version);

    constructor(address initialAdmin) {
        if (initialAdmin == address(0)) revert InvalidAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(ORGANISER_ROLE, initialAdmin);
    }

    function createDistribution(
        bytes32 distributionId,
        bytes32 manifestHash,
        address token,
        uint256 totalAmount,
        uint256 version
    ) external onlyRole(ORGANISER_ROLE) {
        if (_distributions[distributionId].state != DistributionState.NONE) {
            revert DistributionAlreadyExists();
        }
        if (manifestHash == bytes32(0) || token == address(0)) revert InvalidAddress();
        if (totalAmount == 0) revert InvalidAmount();
        if (_versionUsed[distributionId][version]) revert VersionAlreadyUsed(version);

        _versionUsed[distributionId][version] = true;
        _distributions[distributionId] = Distribution({
            distributionId: distributionId,
            manifestHash: manifestHash,
            organiser: msg.sender,
            token: token,
            version: version,
            totalAmount: totalAmount,
            fundedAmount: 0,
            distributedAmount: 0,
            state: DistributionState.CREATED,
            createdAt: block.timestamp,
            approvedAt: 0
        });

        emit DistributionCreated(distributionId, manifestHash, msg.sender, token, totalAmount, version);
    }

    function fundDistribution(bytes32 distributionId, uint256 amount) external nonReentrant onlyRole(ORGANISER_ROLE) {
        Distribution storage dist = _distributions[distributionId];
        if (dist.state == DistributionState.NONE) revert DistributionNotFound();
        if (dist.state != DistributionState.CREATED && dist.state != DistributionState.FUNDED) {
            revert InvalidState(DistributionState.CREATED, dist.state);
        }
        if (amount == 0) revert InvalidAmount();

        uint256 balanceBefore = IERC20(dist.token).balanceOf(address(this));
        IERC20(dist.token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 balanceAfter = IERC20(dist.token).balanceOf(address(this));
        uint256 received = balanceAfter - balanceBefore;

        dist.fundedAmount += received;
        if (dist.fundedAmount >= dist.totalAmount) {
            dist.state = DistributionState.FUNDED;
        }

        emit DistributionFunded(distributionId, msg.sender, received);
    }

    function approveDistribution(bytes32 distributionId) external onlyRole(ORGANISER_ROLE) {
        Distribution storage dist = _distributions[distributionId];
        if (dist.state == DistributionState.NONE) revert DistributionNotFound();
        if (dist.state != DistributionState.FUNDED) {
            revert InvalidState(DistributionState.FUNDED, dist.state);
        }
        if (dist.fundedAmount < dist.totalAmount) {
            revert InsufficientEscrowBalance(dist.totalAmount, dist.fundedAmount);
        }

        dist.state = DistributionState.APPROVED;
        dist.approvedAt = block.timestamp;

        emit DistributionApproved(distributionId, dist.manifestHash, msg.sender);
    }

    function executeDistribution(
        bytes32 distributionId,
        address[] calldata recipients,
        uint256[] calldata amounts
    ) external nonReentrant onlyRole(ORGANISER_ROLE) {
        _executePayoutBatch(distributionId, 0, recipients, amounts, true);
    }

    function executeBatch(
        bytes32 distributionId,
        uint256 batchIndex,
        address[] calldata recipients,
        uint256[] calldata amounts
    ) external nonReentrant onlyRole(ORGANISER_ROLE) {
        _executePayoutBatch(distributionId, batchIndex, recipients, amounts, false);
    }

    function _executePayoutBatch(
        bytes32 distributionId,
        uint256 batchIndex,
        address[] calldata recipients,
        uint256[] calldata amounts,
        bool requireExactCompletion
    ) internal {
        Distribution storage dist = _distributions[distributionId];
        if (dist.state == DistributionState.NONE) revert DistributionNotFound();
        if (dist.state != DistributionState.APPROVED && dist.state != DistributionState.EXECUTING) {
            revert InvalidState(DistributionState.APPROVED, dist.state);
        }
        if (_batchExecuted[distributionId][batchIndex]) revert BatchAlreadyExecuted(batchIndex);
        if (recipients.length == 0 || recipients.length != amounts.length) revert LengthMismatch();

        _batchExecuted[distributionId][batchIndex] = true;
        dist.state = DistributionState.EXECUTING;

        uint256 batchTotal = 0;
        for (uint256 i = 0; i < recipients.length; i++) {
            address recipient = recipients[i];
            uint256 amount = amounts[i];
            if (recipient == address(0)) revert InvalidAddress();
            if (amount == 0) revert InvalidAmount();
            if (_recipientPaid[distributionId][recipient]) revert RecipientAlreadyPaid(recipient);

            _recipientPaid[distributionId][recipient] = true;
            _recipientAmountPaid[distributionId][recipient] = amount;
            batchTotal += amount;
        }

        uint256 remainingApproved = dist.totalAmount - dist.distributedAmount;
        if (batchTotal > remainingApproved) {
            revert TotalExceedsApprovedAmount(batchTotal, remainingApproved);
        }
        if (requireExactCompletion && batchTotal != remainingApproved) {
            revert TotalExceedsApprovedAmount(batchTotal, remainingApproved);
        }

        uint256 available = dist.fundedAmount - dist.distributedAmount;
        if (batchTotal > available) {
            revert InsufficientEscrowBalance(batchTotal, available);
        }

        dist.distributedAmount += batchTotal;
        if (dist.distributedAmount == dist.totalAmount) {
            dist.state = DistributionState.COMPLETED;
        }

        IERC20 token = IERC20(dist.token);
        for (uint256 i = 0; i < recipients.length; i++) {
            token.safeTransfer(recipients[i], amounts[i]);
            emit RecipientPaid(distributionId, recipients[i], amounts[i], batchIndex);
        }

        if (dist.state == DistributionState.COMPLETED) {
            emit DistributionCompleted(distributionId, dist.distributedAmount);
        }
    }

    function cancelDistribution(bytes32 distributionId) external onlyRole(ORGANISER_ROLE) {
        Distribution storage dist = _distributions[distributionId];
        if (dist.state == DistributionState.NONE) revert DistributionNotFound();
        if (
            dist.state == DistributionState.EXECUTING ||
            dist.state == DistributionState.COMPLETED ||
            dist.state == DistributionState.CANCELLED
        ) {
            revert InvalidState(DistributionState.CREATED, dist.state);
        }

        dist.state = DistributionState.CANCELLED;
        emit DistributionCancelled(distributionId, msg.sender);
    }

    function refundUnusedFunds(bytes32 distributionId) external nonReentrant onlyRole(ORGANISER_ROLE) {
        Distribution storage dist = _distributions[distributionId];
        if (dist.state == DistributionState.NONE) revert DistributionNotFound();
        if (dist.state != DistributionState.CANCELLED && dist.state != DistributionState.COMPLETED) {
            revert InvalidState(DistributionState.CANCELLED, dist.state);
        }

        uint256 refundable = dist.fundedAmount - dist.distributedAmount;
        if (refundable == 0) revert InvalidAmount();

        dist.fundedAmount -= refundable;
        IERC20(dist.token).safeTransfer(dist.organiser, refundable);

        emit UnusedFundsRefunded(distributionId, dist.organiser, refundable);
    }

    function getDistributionStatus(bytes32 distributionId)
        external
        view
        returns (
            bytes32 manifestHash,
            address organiser,
            address token,
            uint256 version,
            uint256 totalAmount,
            uint256 fundedAmount,
            uint256 distributedAmount,
            DistributionState state
        )
    {
        Distribution storage dist = _distributions[distributionId];
        return (
            dist.manifestHash,
            dist.organiser,
            dist.token,
            dist.version,
            dist.totalAmount,
            dist.fundedAmount,
            dist.distributedAmount,
            dist.state
        );
    }

    function getRecipientStatus(bytes32 distributionId, address recipient)
        external
        view
        returns (bool paid, uint256 amountPaid)
    {
        return (_recipientPaid[distributionId][recipient], _recipientAmountPaid[distributionId][recipient]);
    }
}
