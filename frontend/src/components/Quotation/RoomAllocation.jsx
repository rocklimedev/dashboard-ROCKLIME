import { useState } from 'react';
import { Button, Input, InputNumber, Select } from 'antd';
import { v4 as uuid } from 'uuid';
import { MinusOutlined, PlusOutlined } from '../Common/AppIcons';
import { getItemLocations } from './quoteRoomGroups';

const label = (location) => [location.floorName, location.roomName].filter(Boolean).join(' / ');
const sameRoom = (a, b) => a.floorId === b.floorId && a.roomId === b.roomId;

export default function RoomAllocation({ item, floors, disabled, onChange, onClose, createRoom }) {
  const [adding, setAdding] = useState(false);
  const [floorId, setFloorId] = useState(item._viewFloorId || floors[0]?.floorId || 'new');
  const [floorName, setFloorName] = useState('');
  const [roomName, setRoomName] = useState('');
  const rooms = floors.flatMap((f) =>
    (f.rooms || []).map((r) => ({
      floorId: f.floorId,
      floorName: f.floorName,
      roomId: r.roomId,
      roomName: r.roomName,
    })),
  );
  const allocations = getItemLocations(item).flatMap((loc) => {
    const room = rooms.find((r) => sameRoom(r, loc));
    return room && loc.assignedQuantity > 0
      ? [{ ...loc, ...room, assignedQuantity: Number(loc.assignedQuantity) }]
      : [];
  });
  const total = Number(item.quantity);
  const remaining = total - allocations.reduce((sum, l) => sum + l.assignedQuantity, 0);
  const available = rooms.filter((room) => !allocations.some((l) => sameRoom(room, l)));
  const canTransfer = remaining === 0 && allocations.length === 1;
  const change = (index, value) => {
    if (value == null || disabled) return;
    const qty = Math.max(
      0,
      Math.min(allocations[index].assignedQuantity + remaining, Math.floor(value)),
    );
    onChange(
      allocations
        .map((l, i) => (i === index ? { ...l, assignedQuantity: qty } : l))
        .filter((l) => l.assignedQuantity > 0),
    );
  };
  const assign = (room) => {
    if (!room || disabled || (!canTransfer && remaining < 1)) return;
    const next = canTransfer
      ? allocations
          .map((l) => ({ ...l, assignedQuantity: l.assignedQuantity - 1 }))
          .filter((l) => l.assignedQuantity > 0)
      : allocations;
    onChange([...next, { ...room, shareId: uuid(), assignedQuantity: 1 }]);
  };
  const saveRoom = () => {
    const room = createRoom(floorId, floorName, roomName);
    if (!room) return;
    assign(room);
    setFloorId(room.floorId);
    setFloorName('');
    setRoomName('');
    setAdding(false);
  };
  return (
    <section className="quote-allocation" aria-label="Room allocation">
      <div className="qa-row">
        <strong>Room allocation</strong>
        <span role="status">
          {total - remaining} of {total} assigned{remaining > 0 ? ' / ' + remaining + ' left' : ''}
        </span>
        <Button size="small" type="link" onClick={onClose}>
          Done
        </Button>
      </div>
      {allocations.map((loc, i) => (
        <div className="qa-row" key={loc.shareId || loc.roomId + '-' + i}>
          <span>{label(loc)}</span>
          <AllocationStepper
            loc={loc}
            remaining={remaining}
            disabled={disabled}
            change={(v) => change(i, v)}
          />
        </div>
      ))}
      {remaining > 0 || canTransfer ? (
        <>
          {canTransfer && (
            <small>Choose another room to move one unit from {label(allocations[0])}.</small>
          )}
          <div className="qa-row">
            {!!available.length && (
              <Select
                disabled={disabled}
                showSearch
                optionFilterProp="label"
                placeholder="Assign one unit to a room"
                aria-label="Assign one unit to a room"
                value={null}
                options={available.map((room, index) => ({ value: index, label: label(room) }))}
                onChange={(index) => assign(available[index])}
              />
            )}
            {rooms.length > 0 && !adding && (
              <Button disabled={disabled} size="small" onClick={() => setAdding(true)}>
                + New room
              </Button>
            )}
          </div>
          {(adding || !rooms.length) && (
            <div className="qa-row qa-create">
              {!!floors.length && (
                <Select
                  aria-label="Floor for new room"
                  value={floorId}
                  onChange={setFloorId}
                  options={[
                    ...floors.map((f) => ({ label: f.floorName || 'Rooms', value: f.floorId })),
                    { value: 'new', label: '+ New floor' },
                  ]}
                />
              )}
              {floorId === 'new' && (
                <Input
                  aria-label="Floor name"
                  placeholder={floors.length ? 'Floor name' : 'Floor name (optional)'}
                  value={floorName}
                  onChange={(e) => setFloorName(e.target.value)}
                />
              )}
              <Input
                aria-label="New room name"
                placeholder="Room name"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
              />
              <Button
                type="primary"
                disabled={
                  disabled ||
                  !roomName.trim() ||
                  !!(floorId === 'new' && floors.length && !floorName.trim())
                }
                onClick={saveRoom}
              >
                Add &amp; assign
              </Button>
              {rooms.length > 0 && (
                <Button type="text" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
              )}
            </div>
          )}
        </>
      ) : (
        <small>Reduce a room quantity to move units to another room.</small>
      )}
    </section>
  );
}

function AllocationStepper({ loc, remaining, disabled, change }) {
  const qty = loc.assignedQuantity;
  return (
    <div className="quote-stepper">
      <Button
        type="text"
        disabled={disabled}
        icon={<MinusOutlined />}
        aria-label={'Release one from ' + label(loc)}
        onClick={() => change(qty - 1)}
      />
      <InputNumber
        variant="borderless"
        aria-label={'Allocated to ' + label(loc)}
        value={qty}
        controls={false}
        disabled={disabled}
        min={0}
        precision={0}
        max={qty + remaining}
        onChange={change}
      />
      <Button
        type="text"
        disabled={disabled || remaining <= 0}
        icon={<PlusOutlined />}
        aria-label={'Assign one more to ' + label(loc)}
        onClick={() => change(qty + 1)}
      />
    </div>
  );
}
